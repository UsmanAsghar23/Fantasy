from collections import defaultdict
from statistics import mean
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.schemas.compare import ComparePlayer, ComparePoint, PlayerComparison
from app.services.analytics_service import (
    PRESET_BY_METRIC,
    find_next_opponent,
    metric_label,
    position_rank,
    to_float,
)
from app.services.season import current_season

MAX_COMPARE = 4


def parse_ids(raw: str) -> list[UUID]:
    """Comma-separated UUIDs, de-duplicated in order. 400 unless there are 1-4."""
    ids: list[UUID] = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            player_id = UUID(part)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid player id: {part}"
            ) from None
        if player_id not in ids:
            ids.append(player_id)
    if not 1 <= len(ids) <= MAX_COMPARE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Compare takes 1 to {MAX_COMPARE} player ids, got {len(ids)}",
        )
    return ids


def _avg(values: list[float]) -> float | None:
    return round(mean(values), 2) if values else None


def compare_players(
    db: Session,
    ids: list[UUID],
    *,
    metric: str = "fpts_ppr",
    season: int | None = None,
    last_n: int | None = None,
) -> PlayerComparison:
    latest_season = current_season(db)
    season = season or latest_season

    players = {
        p.id: p
        for p in db.scalars(
            select(Player).options(joinedload(Player.team)).where(Player.id.in_(ids))
        )
    }
    missing = [str(i) for i in ids if i not in players]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Player not found: {', '.join(missing)}",
        )

    games = db.scalars(
        select(Game).where(Game.season == season, Game.season_type == "REG")
    ).all()
    schedule: dict[str, dict[int, Game]] = defaultdict(dict)
    completed_weeks: set[int] = set()
    for game in games:
        schedule[game.home_team][game.week] = game
        schedule[game.away_team][game.week] = game
        if game.home_score is not None:
            completed_weeks.add(game.week)

    weeks = sorted({g.week for g in games})
    if last_n:
        last_completed = max(completed_weeks, default=0)
        weeks = [w for w in weeks if w <= last_completed][-last_n:]

    logs: dict[UUID, dict[int, PlayerGameLog]] = defaultdict(dict)
    for log in db.scalars(
        select(PlayerGameLog).where(
            PlayerGameLog.player_id.in_(ids),
            PlayerGameLog.season == season,
            PlayerGameLog.season_type == "REG",
        )
    ):
        logs[log.player_id][log.week] = log

    preset = PRESET_BY_METRIC.get(metric, "ppr")
    out: list[ComparePlayer] = []
    for player_id in ids:
        player = players[player_id]
        abbr = player.team.abbreviation if player.team else None
        team_games = schedule.get(abbr, {}) if abbr else {}
        player_logs = logs[player_id]

        points = [
            _point(week, player_logs.get(week), team_games, completed_weeks, abbr, metric)
            for week in weeks
        ]
        season_values = [
            v
            for week in sorted(player_logs)
            if (v := to_float(player_logs[week].stats.get(metric))) is not None
        ]
        _, rank, total = position_rank(db, player=player, metric=metric, season=season)
        next_opp = find_next_opponent(db, player=player, season=latest_season, preset=preset)

        out.append(
            ComparePlayer(
                player_id=player.id,
                name=player.name,
                position=player.position,
                team=abbr,
                headshot_url=player.headshot_url,
                bye_week=player.team.bye_week if player.team else None,
                injury_status=player.injury_status,
                points=points,
                season_avg=_avg(season_values),
                last3_avg=_avg(season_values[-3:]),
                position_rank=rank,
                position_total=total,
                next_opponent=next_opp.abbreviation if next_opp else None,
                next_opponent_rank_vs_pos=next_opp.defense_rank if next_opp else None,
            )
        )

    return PlayerComparison(
        season=season,
        current_season=latest_season,
        metric=metric,
        metric_label=metric_label(metric),
        weeks=weeks,
        players=out,
    )


def _point(
    week: int,
    log: PlayerGameLog | None,
    team_games: dict[int, Game],
    completed_weeks: set[int],
    abbr: str | None,
    metric: str,
) -> ComparePoint:
    if log is not None:
        value = to_float(log.stats.get(metric))
        return ComparePoint(
            week=week,
            value=round(value, 2) if value is not None else None,
            opponent=log.opponent_abbreviation,
            home_away=log.home_away,
            status="played",
        )

    game = team_games.get(week)
    if game is None:
        # A team with no schedule at all (or no team) can't be on bye; it just has no data.
        if team_games:
            return ComparePoint(week=week, value=None, opponent=None, status="bye")
        week_status = "dnp" if week in completed_weeks else "upcoming"
        return ComparePoint(week=week, value=None, opponent=None, status=week_status)

    is_home = game.home_team == abbr
    return ComparePoint(
        week=week,
        value=None,
        opponent=game.away_team if is_home else game.home_team,
        home_away="H" if is_home else "A",
        status="upcoming" if game.home_score is None else "dnp",
    )
