"""NFL sync from nflverse: current rosters, weekly logs, season stats, DST and matchup context."""

import logging
import uuid
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any, Protocol
from zoneinfo import ZoneInfo

import nflreadpy as nfl
import polars as pl
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models.defense_vs_position import DefenseVsPosition
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.models.team import Team
from app.services import scoring
from app.services.season import NflState, get_nfl_state
from app.services.sync.common import (
    clean_stats,
    require_columns,
    upsert_defense_vs_position,
    upsert_game_logs,
    upsert_games,
    upsert_season_stats,
    upsert_team,
)
from app.services.sync.sleeper_players import load_sleeper_players, normalize_name, sleeper_team

logger = logging.getLogger(__name__)

FANTASY_POSITIONS = ("QB", "RB", "WR", "TE", "K")
EXCLUDED_ROSTER_STATUSES = ("CUT", "RET")
DVP_POSITION_MAP = {"QB": "QB", "RB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "K": "K"}
EASTERN = ZoneInfo("America/New_York")

ROSTER_COLUMNS = (
    "team",
    "week",
    "position",
    "status",
    "full_name",
    "gsis_id",
    "sleeper_id",
    "espn_id",
    "yahoo_id",
    "headshot_url",
)
SCHEDULE_COLUMNS = (
    "game_id",
    "season",
    "game_type",
    "week",
    "gameday",
    "gametime",
    "home_team",
    "away_team",
    "home_score",
    "away_score",
)
KICKING_COLUMNS = (
    "fg_made_0_19",
    "fg_made_20_29",
    "fg_made_30_39",
    "fg_made_40_49",
    "fg_made_50_59",
    "fg_made_60_",
    "pat_made",
    *scoring.KICKER_MISS_KEYS,
)
WEEKLY_COLUMNS = (
    "player_id",
    "position",
    "season",
    "week",
    "season_type",
    "game_id",
    "team",
    "opponent_team",
    "fantasy_points",
    "fantasy_points_ppr",
    *KICKING_COLUMNS,
)
SEASON_COLUMNS = (
    "player_id",
    "season",
    "games",
    "fantasy_points",
    "fantasy_points_ppr",
    *KICKING_COLUMNS,
)
TEAM_STATS_COLUMNS = (
    "season",
    "week",
    "season_type",
    "game_id",
    "team",
    "opponent_team",
    *scoring.DST_EVENT_POINTS,
)
DST_EXTRA_STATS = ("def_qb_hits", "def_pass_defended", "def_fumbles_forced")
STAT_EXCLUDE = {
    "player_id",
    "player_name",
    "player_display_name",
    "position",
    "position_group",
    "headshot_url",
    "season",
    "week",
    "season_type",
    "game_id",
    "team",
    "opponent_team",
    "recent_team",
}
UNIQUE_ID_FIELDS = ("sleeper_id", "espn_id")


class NflverseSource(Protocol):
    def teams(self) -> pl.DataFrame: ...

    def schedules(self, seasons: list[int]) -> pl.DataFrame: ...

    def rosters(self, seasons: list[int]) -> pl.DataFrame: ...

    def player_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame: ...

    def team_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame: ...


class NflreadpySource:
    def teams(self) -> pl.DataFrame:
        return nfl.load_teams()

    def schedules(self, seasons: list[int]) -> pl.DataFrame:
        return nfl.load_schedules(seasons=seasons)

    def rosters(self, seasons: list[int]) -> pl.DataFrame:
        return nfl.load_rosters(seasons=seasons)

    def player_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame:
        return nfl.load_player_stats(seasons=seasons, summary_level=summary_level)

    def team_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame:
        return nfl.load_team_stats(seasons=seasons, summary_level=summary_level)


SleeperLoader = Callable[[], dict[str, dict[str, Any]] | None]


@dataclass
class SyncCounts:
    season: int
    teams: int = 0
    games: int = 0
    active_players: int = 0
    inactive_players: int = 0
    dst_players: int = 0
    weekly_logs: int = 0
    season_stats: int = 0
    defense_rows: int = 0
    sleeper_unmatched: int = 0

    def as_dict(self) -> dict[str, int]:
        return asdict(self)


def current_roster(rosters: pl.DataFrame) -> pl.DataFrame:
    """Each team's latest roster week, fantasy positions only, without cut/retired players.

    nflverse keeps one row per player tagged with the last week they were rostered, and a
    team on bye has no rows for that week, so "latest" must be per team.
    """
    require_columns(rosters, ROSTER_COLUMNS, "load_rosters")
    latest = rosters.group_by("team").agg(pl.col("week").max().alias("_latest_week"))
    return (
        rosters.join(latest, on="team")
        .filter(
            (pl.col("week") == pl.col("_latest_week"))
            & pl.col("position").is_in(FANTASY_POSITIONS)
            & ~pl.col("status").fill_null("").is_in(EXCLUDED_ROSTER_STATUSES)
            & pl.col("gsis_id").is_not_null()
        )
        .drop("_latest_week")
        .unique(subset="gsis_id", keep="first", maintain_order=True)
    )


def bye_weeks(schedule: pl.DataFrame, season: int) -> dict[str, int]:
    reg = schedule.filter((pl.col("season") == season) & (pl.col("game_type") == "REG"))
    if reg.is_empty():
        return {}
    all_weeks = set(range(1, int(reg["week"].max()) + 1))
    played: dict[str, set[int]] = defaultdict(set)
    for week, home, away in reg.select(["week", "home_team", "away_team"]).iter_rows():
        played[home].add(week)
        played[away].add(week)
    return {team: min(all_weeks - weeks) for team, weeks in played.items() if all_weeks - weeks}


def _kickoff(gameday: str | None, gametime: str | None) -> datetime | None:
    if not gameday or not gametime:
        return None
    try:
        return datetime.fromisoformat(f"{gameday}T{gametime}").replace(tzinfo=EASTERN)
    except ValueError:
        return None


def game_rows(schedule: pl.DataFrame) -> list[dict[str, Any]]:
    require_columns(schedule, SCHEDULE_COLUMNS, "load_schedules")
    return [
        {
            "game_id": row["game_id"],
            "season": int(row["season"]),
            "week": int(row["week"]),
            "season_type": "REG" if row["game_type"] == "REG" else "POST",
            "home_team": row["home_team"],
            "away_team": row["away_team"],
            "kickoff": _kickoff(row["gameday"], row["gametime"]),
            "home_score": row["home_score"],
            "away_score": row["away_score"],
        }
        for row in schedule.iter_rows(named=True)
    ]


def _points_allowed(game: dict[str, Any] | None, team: str) -> float | None:
    if not game or game["home_score"] is None or game["away_score"] is None:
        return None
    if team == game["home_team"]:
        return game["away_score"]
    if team == game["away_team"]:
        return game["home_score"]
    return None


def _home_away(game: dict[str, Any] | None, team: str | None) -> str | None:
    if not game or not team:
        return None
    if team == game["home_team"]:
        return "H"
    if team == game["away_team"]:
        return "A"
    return None


def defense_vs_position_rows(
    weekly: pl.DataFrame,
    games: list[dict[str, Any]],
    season: int,
) -> list[dict[str, Any]]:
    """Per-game fantasy points each defense allowed by position, ranked 1 = fewest allowed."""
    games_played: Counter[str] = Counter()
    for game in games:
        if (
            game["season"] == season
            and game["season_type"] == "REG"
            and game["home_score"] is not None
            and game["away_score"] is not None
        ):
            games_played[game["home_team"]] += 1
            games_played[game["away_team"]] += 1

    totals: dict[tuple[str, str], dict[str, float]] = defaultdict(
        lambda: dict.fromkeys(scoring.PRESETS, 0.0)
    )
    current = weekly.filter((pl.col("season") == season) & (pl.col("season_type") == "REG"))
    for row in current.iter_rows(named=True):
        position = DVP_POSITION_MAP.get(row.get("position") or "")
        defense = row.get("opponent_team")
        if not position or not defense:
            continue
        points = scoring.fantasy_points(position, row)
        for preset in scoring.PRESETS:
            totals[(defense, position)][preset] += points[scoring.FPTS_KEYS[preset]]

    rows: list[dict[str, Any]] = []
    for position in dict.fromkeys(DVP_POSITION_MAP.values()):
        entries = []
        for defense, n in sorted(games_played.items()):
            allowed = totals.get((defense, position), dict.fromkeys(scoring.PRESETS, 0.0))
            entry: dict[str, Any] = {
                "season": season,
                "team": defense,
                "position": position,
                "games": n,
            }
            for preset in scoring.PRESETS:
                entry[f"fpts_allowed_{preset}"] = round(allowed[preset] / n, 2)
            entries.append(entry)
        for preset in scoring.PRESETS:
            key = f"fpts_allowed_{preset}"
            for entry in entries:
                entry[f"rank_{preset}"] = 1 + sum(1 for other in entries if other[key] < entry[key])
        rows.extend(entries)
    return rows


def _id_str(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, float):
        if value != value:
            return None
        value = int(value)
    text = str(value).strip()
    return text or None


def roster_specs(roster: pl.DataFrame, team_by_abbr: dict[str, Team]) -> list[dict[str, Any]]:
    return [
        {
            "external_id": row["gsis_id"],
            "name": row["full_name"],
            "position": row["position"],
            "status": row["status"],
            "team": team_by_abbr.get(row["team"]),
            "team_abbr": row["team"],
            "sleeper_id": _id_str(row["sleeper_id"]),
            "espn_id": _id_str(row["espn_id"]),
            "yahoo_id": _id_str(row["yahoo_id"]),
            "headshot_url": row["headshot_url"],
        }
        for row in roster.iter_rows(named=True)
    ]


def dst_specs(
    teams: list[str],
    team_rows: dict[str, dict[str, Any]],
    team_by_abbr: dict[str, Team],
) -> list[dict[str, Any]]:
    specs = []
    for abbr in teams:
        info = team_rows.get(abbr, {})
        specs.append(
            {
                "external_id": f"DST_{abbr}",
                "name": f"{info.get('team_name') or abbr} D/ST",
                "position": "DST",
                "status": "ACT",
                "team": team_by_abbr.get(abbr),
                "team_abbr": abbr,
                "sleeper_id": sleeper_team(abbr),
                "espn_id": None,
                "yahoo_id": None,
                "headshot_url": info.get("team_logo_espn"),
                "injury_status": None,
            }
        )
    return specs


def match_sleeper(specs: list[dict[str, Any]], sleeper_players: dict[str, dict[str, Any]]) -> int:
    """Fill missing sleeper_id (gsis_id first, then name + team + position) and injury status.

    Returns the number of players still without a Sleeper id.
    """
    by_gsis: dict[str, str] = {}
    by_key: dict[tuple[str, str, str], str | None] = {}
    for sid, info in sleeper_players.items():
        if info.get("position") not in FANTASY_POSITIONS:
            continue
        gsis = _id_str(info.get("gsis_id"))
        if gsis:
            by_gsis[gsis] = sid
        key = (normalize_name(info.get("full_name")), info.get("team") or "", info["position"])
        by_key[key] = None if key in by_key else sid

    taken = {spec["sleeper_id"] for spec in specs if spec.get("sleeper_id")}
    unmatched = 0
    for spec in specs:
        if spec["position"] == "DST":
            continue
        if not spec.get("sleeper_id"):
            key = (
                normalize_name(spec["name"]),
                sleeper_team(spec["team_abbr"]) or "",
                spec["position"],
            )
            sid = by_gsis.get(spec["external_id"]) or by_key.get(key)
            if sid and sid not in taken:
                spec["sleeper_id"] = sid
                taken.add(sid)
            else:
                unmatched += 1
                continue
        spec["injury_status"] = sleeper_players.get(spec["sleeper_id"], {}).get("injury_status")
    return unmatched


def upsert_players(db: Session, specs: list[dict[str, Any]]) -> dict[str, Player]:
    """Upsert the active set and mark every other player inactive (never deleted)."""
    existing = {p.external_id: p for p in db.scalars(select(Player))}

    for field in UNIQUE_ID_FIELDS:
        wanted: dict[str, str] = {}
        for spec in specs:
            value = spec.get(field)
            if not value:
                continue
            if value in wanted:
                spec[field] = None
            else:
                wanted[value] = spec["external_id"]
        for player in existing.values():
            holder = wanted.get(getattr(player, field) or "")
            if holder and holder != player.external_id:
                setattr(player, field, None)
    db.flush()

    active: dict[str, Player] = {}
    for spec in specs:
        player = existing.get(spec["external_id"])
        if player is None:
            player = Player(id=uuid.uuid4(), external_id=spec["external_id"])
            db.add(player)
        player.name = spec["name"]
        player.position = spec["position"]
        player.status = spec["status"]
        player.team_id = spec["team"].id if spec["team"] else None
        for field in ("sleeper_id", "espn_id", "yahoo_id", "headshot_url"):
            if spec.get(field) is not None:
                setattr(player, field, spec[field])
        if "injury_status" in spec:
            player.injury_status = spec["injury_status"]
        player.is_active = True
        active[spec["external_id"]] = player
    db.flush()

    db.execute(
        update(Player)
        .where(Player.external_id.not_in(list(active)), Player.is_active.is_(True))
        .values(is_active=False)
        .execution_options(synchronize_session=False)
    )
    return active


def _weekly_log_rows(
    weekly: pl.DataFrame,
    players: dict[str, Player],
    game_by_id: dict[str, dict[str, Any]],
    team_by_abbr: dict[str, Team],
) -> list[dict[str, Any]]:
    exclude = STAT_EXCLUDE | {c for c in weekly.columns if c.endswith(("_list", "_distance"))}
    rows: dict[tuple, dict[str, Any]] = {}
    for row in weekly.filter(pl.col("player_id").is_in(list(players))).iter_rows(named=True):
        player = players[row["player_id"]]
        opponent = row["opponent_team"]
        stats = clean_stats(row, exclude) | scoring.fantasy_points(player.position, row)
        key = (player.id, int(row["season"]), int(row["week"]))
        rows[key] = {
            "player_id": player.id,
            "season": key[1],
            "week": key[2],
            "season_type": row["season_type"] or "REG",
            "game_id": row["game_id"],
            "home_away": _home_away(game_by_id.get(row["game_id"]), row["team"]),
            "opponent_team_id": team_by_abbr[opponent].id if opponent in team_by_abbr else None,
            "opponent_abbreviation": opponent,
            "stats": stats,
        }
    return list(rows.values())


def _dst_rows(
    team_stats: pl.DataFrame,
    dst_players: dict[str, Player],
    game_by_id: dict[str, dict[str, Any]],
    team_by_abbr: dict[str, Team],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Weekly DST logs plus regular-season totals built from those logs."""
    extras = [c for c in DST_EXTRA_STATS if c in team_stats.columns]
    stat_keys = [*scoring.DST_EVENT_POINTS, *extras]
    logs: dict[tuple, dict[str, Any]] = {}
    for row in team_stats.filter(pl.col("team").is_in(list(dst_players))).iter_rows(named=True):
        player = dst_players[row["team"]]
        game = game_by_id.get(row["game_id"])
        allowed = _points_allowed(game, row["team"])
        stats: dict[str, Any] = {k: row[k] for k in stat_keys if row[k] is not None}
        if allowed is not None:
            stats["points_allowed"] = allowed
        stats |= scoring.dst_points(row, allowed)
        opponent = row["opponent_team"]
        key = (player.id, int(row["season"]), int(row["week"]))
        logs[key] = {
            "player_id": player.id,
            "season": key[1],
            "week": key[2],
            "season_type": row["season_type"] or "REG",
            "game_id": row["game_id"],
            "home_away": _home_away(game, row["team"]),
            "opponent_team_id": team_by_abbr[opponent].id if opponent in team_by_abbr else None,
            "opponent_abbreviation": opponent,
            "stats": stats,
        }

    totals: dict[tuple, dict[str, Any]] = {}
    for log in logs.values():
        if log["season_type"] != "REG":
            continue
        key = (log["player_id"], log["season"])
        total = totals.setdefault(
            key,
            {"player_id": key[0], "season": key[1], "games_played": 0, "stats": Counter()},
        )
        total["games_played"] += 1
        total["stats"].update(log["stats"])
    season_rows = [
        {**t, "stats": {k: round(v, 2) for k, v in t["stats"].items()}} for t in totals.values()
    ]
    return list(logs.values()), season_rows


def _season_rows(reg: pl.DataFrame, players: dict[str, Player]) -> list[dict[str, Any]]:
    exclude = STAT_EXCLUDE | {c for c in reg.columns if c.endswith(("_list", "_distance"))}
    rows: dict[tuple, dict[str, Any]] = {}
    for row in reg.filter(pl.col("player_id").is_in(list(players))).iter_rows(named=True):
        player = players[row["player_id"]]
        stats = clean_stats(row, exclude) | scoring.fantasy_points(player.position, row)
        key = (player.id, int(row["season"]))
        rows[key] = {
            "player_id": player.id,
            "season": key[1],
            "games_played": int(row["games"] or 0),
            "stats": stats,
        }
    return list(rows.values())


def sync_nfl(
    db: Session,
    *,
    season: int | None = None,
    source: NflverseSource | None = None,
    state: NflState | None = None,
    sleeper_loader: SleeperLoader | None = None,
) -> SyncCounts:
    source = source or NflreadpySource()
    sleeper_loader = sleeper_loader or load_sleeper_players
    if season is None:
        season = (state or get_nfl_state()).season
    seasons = [season, season - 1]
    counts = SyncCounts(season=season)

    teams_df = source.teams()
    require_columns(teams_df, ("team_abbr", "team_name"), "load_teams")
    schedule = source.schedules(seasons)
    games = game_rows(schedule)
    current_teams = sorted(
        {g["home_team"] for g in games if g["season"] == season}
        | {g["away_team"] for g in games if g["season"] == season}
    )
    if not current_teams:
        raise RuntimeError(f"nflverse has no {season} schedule yet; nothing to sync")

    byes = bye_weeks(schedule, season)
    team_rows = {r["team_abbr"]: r for r in teams_df.iter_rows(named=True) if r["team_abbr"]}
    team_by_abbr = {
        abbr: upsert_team(
            db,
            external_id=abbr,
            name=info["team_name"] or abbr,
            abbreviation=abbr,
            bye_week=byes.get(abbr),
        )
        for abbr, info in team_rows.items()
    }
    counts.teams = len(current_teams)
    counts.games = upsert_games(db, games)
    game_by_id = {g["game_id"]: g for g in games}

    roster = current_roster(source.rosters([season]))
    specs = roster_specs(roster, team_by_abbr)
    known_sleeper = {
        p.external_id: p.sleeper_id
        for p in db.scalars(select(Player).where(Player.sleeper_id.is_not(None)))
    }
    for spec in specs:
        spec["sleeper_id"] = spec["sleeper_id"] or known_sleeper.get(spec["external_id"])

    sleeper_players = sleeper_loader()
    if sleeper_players is None:
        counts.sleeper_unmatched = sum(1 for spec in specs if not spec["sleeper_id"])
    else:
        counts.sleeper_unmatched = match_sleeper(specs, sleeper_players)
    logger.info("Players without a Sleeper id: %d", counts.sleeper_unmatched)

    dst = dst_specs(current_teams, team_rows, team_by_abbr)
    players = upsert_players(db, specs + dst)
    skill_players = {ext: p for ext, p in players.items() if p.position != "DST"}
    dst_players = {spec["team_abbr"]: players[spec["external_id"]] for spec in dst}
    counts.active_players = len(players)
    counts.dst_players = len(dst_players)
    counts.inactive_players = (
        db.scalar(select(func.count()).select_from(Player).where(Player.is_active.is_(False)))
        or 0
    )

    weekly = source.player_stats(seasons, "week")
    require_columns(weekly, WEEKLY_COLUMNS, "load_player_stats(summary_level='week')")
    team_stats = source.team_stats(seasons, "week")
    require_columns(team_stats, TEAM_STATS_COLUMNS, "load_team_stats(summary_level='week')")
    reg = source.player_stats(seasons, "reg")
    require_columns(reg, SEASON_COLUMNS, "load_player_stats(summary_level='reg')")

    dst_logs, dst_seasons = _dst_rows(team_stats, dst_players, game_by_id, team_by_abbr)
    counts.weekly_logs = upsert_game_logs(
        db, _weekly_log_rows(weekly, skill_players, game_by_id, team_by_abbr) + dst_logs
    )
    counts.season_stats = upsert_season_stats(db, _season_rows(reg, skill_players) + dst_seasons)
    counts.defense_rows = upsert_defense_vs_position(
        db, defense_vs_position_rows(weekly, games, season)
    )

    oldest = season - 1
    db.execute(delete(PlayerSeasonStat).where(PlayerSeasonStat.season < oldest))
    db.execute(delete(PlayerGameLog).where(PlayerGameLog.season < oldest))
    db.execute(delete(DefenseVsPosition).where(DefenseVsPosition.season < oldest))
    db.commit()
    from app.services.player_service import clear_list_cache
    from app.services.season import clear_cache as clear_season_cache

    clear_season_cache()
    clear_list_cache()
    return counts
