"""Read-only wrapper around espn_api.football.League. Never logs cookies."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from espn_api.football import League as EspnLeague
from espn_api.requests.espn_requests import ESPNAccessDenied, ESPNInvalidLeague, ESPNUnknownError

# lineupSlotId labels that are not starting spots.
BENCH_SLOTS = {"BE", "BN"}
IR_SLOTS = {"IR"}
REC_STAT_IDS = {41, 53}


class EspnError(Exception):
    """ESPN is unreachable or returned something unexpected."""


class EspnAuthError(EspnError):
    """Private league / expired cookies — caller should mark needs_reauth."""


class EspnNotFound(EspnError):
    pass


@dataclass(frozen=True)
class EspnTeamOption:
    team_id: str
    name: str


@dataclass(frozen=True)
class EspnRosterPlayer:
    name: str
    espn_id: str | None
    pro_team: str | None
    position: str | None
    slot: str
    lineup_slot: str | None
    match_key: str = field(repr=False)


@dataclass(frozen=True)
class EspnLeagueSnapshot:
    league_id: str
    name: str
    season: int
    scoring_preset: str
    roster_positions: list[str]
    team_id: str
    team_name: str
    roster: list[EspnRosterPlayer]


LeagueFactory = Callable[..., Any]


def scoring_preset(scoring_format: list[dict[str, Any]] | None) -> str:
    """Points per reception → preset. Defaults to ppr when ESPN doesn't list REC."""
    for item in scoring_format or []:
        if item.get("id") in REC_STAT_IDS or item.get("abbr") == "REC":
            try:
                points = float(item.get("points") or 0)
            except (TypeError, ValueError):
                points = 0.0
            if points >= 0.75:
                return "ppr"
            if points >= 0.25:
                return "half"
            return "std"
    return "ppr"


def classify_lineup_slot(lineup_slot: str | None) -> tuple[str, str | None]:
    label = (lineup_slot or "").strip() or None
    if label in IR_SLOTS:
        return "ir", "IR"
    if label in BENCH_SLOTS:
        return "bench", "BE"
    return "starter", label


def expand_roster_positions(position_slot_counts: dict[str, int] | None) -> list[str]:
    out: list[str] = []
    for pos, count in (position_slot_counts or {}).items():
        try:
            n = int(count)
        except (TypeError, ValueError):
            continue
        if n <= 0:
            continue
        out.extend([pos] * n)
    return out


def _match_key(*, position: str | None, espn_id: Any, pro_team: str | None) -> str:
    if position == "D/ST":
        return f"dst:{(pro_team or '').upper()}"
    return f"espn:{espn_id}"


def _roster_player(player: Any) -> EspnRosterPlayer:
    lineup = getattr(player, "lineupSlot", None) or None
    slot, lineup_slot = classify_lineup_slot(lineup)
    position = getattr(player, "position", None) or None
    espn_id = getattr(player, "playerId", None)
    pro_team = getattr(player, "proTeam", None) or None
    if pro_team in (None, "None", "0"):
        pro_team = None
    return EspnRosterPlayer(
        name=getattr(player, "name", None) or "Unknown",
        espn_id=str(espn_id) if espn_id not in (None, "") else None,
        pro_team=pro_team,
        position=position,
        slot=slot,
        lineup_slot=lineup_slot,
        match_key=_match_key(position=position, espn_id=espn_id, pro_team=pro_team),
    )


def _open_league(
    league_id: str | int,
    year: int,
    *,
    espn_s2: str | None,
    swid: str | None,
    league_factory: LeagueFactory,
) -> Any:
    try:
        return league_factory(
            league_id=int(league_id),
            year=int(year),
            espn_s2=espn_s2 or None,
            swid=swid or None,
        )
    except ESPNAccessDenied as exc:
        raise EspnAuthError(
            str(exc) or "ESPN denied access; cookies may be required or expired"
        ) from exc
    except ESPNInvalidLeague as exc:
        raise EspnNotFound(str(exc) or f"ESPN league {league_id} not found") from exc
    except ESPNUnknownError as exc:
        raise EspnError(str(exc)) from exc
    except Exception as exc:
        # espn_api sometimes raises bare Exception on network / parse failures.
        message = str(exc)
        if "401" in message or "403" in message or "espn_s2" in message.lower():
            raise EspnAuthError(message) from exc
        raise EspnError(message) from exc


def list_teams(
    league_id: str | int,
    year: int,
    *,
    espn_s2: str | None = None,
    swid: str | None = None,
    league_factory: LeagueFactory | None = None,
) -> tuple[str, list[EspnTeamOption]]:
    league = _open_league(
        league_id,
        year,
        espn_s2=espn_s2,
        swid=swid,
        league_factory=league_factory or EspnLeague,
    )
    name = getattr(getattr(league, "settings", None), "name", None) or f"ESPN {league_id}"
    teams = [
        EspnTeamOption(team_id=str(team.team_id), name=team.team_name)
        for team in getattr(league, "teams", []) or []
    ]
    return name, teams


@dataclass(frozen=True)
class EspnLeagueRostered:
    """Ids needed to mark players already on any roster in the league."""

    espn_ids: frozenset[str]
    dst_teams: frozenset[str]


def list_league_rostered(
    league_id: str | int,
    year: int,
    *,
    espn_s2: str | None = None,
    swid: str | None = None,
    league_factory: LeagueFactory | None = None,
) -> EspnLeagueRostered:
    league = _open_league(
        league_id,
        year,
        espn_s2=espn_s2,
        swid=swid,
        league_factory=league_factory or EspnLeague,
    )
    espn_ids: set[str] = set()
    dst_teams: set[str] = set()
    for team in getattr(league, "teams", []) or []:
        for player in getattr(team, "roster", []) or []:
            entry = _roster_player(player)
            if entry.position == "D/ST":
                if entry.pro_team:
                    dst_teams.add(entry.pro_team.upper())
            elif entry.espn_id:
                espn_ids.add(entry.espn_id)
    return EspnLeagueRostered(
        espn_ids=frozenset(espn_ids), dst_teams=frozenset(dst_teams)
    )


def load_team_snapshot(
    league_id: str | int,
    year: int,
    team_id: str | int,
    *,
    espn_s2: str | None = None,
    swid: str | None = None,
    league_factory: LeagueFactory | None = None,
) -> EspnLeagueSnapshot:
    league = _open_league(
        league_id,
        year,
        espn_s2=espn_s2,
        swid=swid,
        league_factory=league_factory or EspnLeague,
    )
    settings = getattr(league, "settings", None)
    team = next(
        (t for t in (getattr(league, "teams", []) or []) if str(t.team_id) == str(team_id)),
        None,
    )
    if team is None:
        raise EspnNotFound(f"No ESPN team {team_id} in league {league_id}")

    scoring = scoring_preset(getattr(settings, "scoring_format", None))
    positions = expand_roster_positions(getattr(settings, "position_slot_counts", None))
    roster = [_roster_player(p) for p in getattr(team, "roster", []) or []]
    return EspnLeagueSnapshot(
        league_id=str(getattr(league, "league_id", league_id)),
        name=getattr(settings, "name", None) or f"ESPN {league_id}",
        season=int(getattr(league, "year", year)),
        scoring_preset=scoring,
        roster_positions=positions,
        team_id=str(team.team_id),
        team_name=team.team_name,
        roster=roster,
    )
