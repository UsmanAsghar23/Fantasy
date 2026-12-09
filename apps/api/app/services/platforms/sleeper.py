"""Read-only client for Sleeper's public API (https://docs.sleeper.com). No auth needed."""

from dataclasses import dataclass, field
from typing import Any, Literal

import httpx

SLEEPER_API = "https://api.sleeper.app/v1"
TIMEOUT_SECONDS = 15

# Lineup slots that aren't starting spots.
NON_STARTER_SLOTS = {"BN", "IR", "TAXI"}

TrendingType = Literal["add", "drop"]


class SleeperError(Exception):
    """Sleeper is unreachable or returned something unexpected."""


class SleeperNotFound(SleeperError):
    pass


@dataclass(frozen=True)
class SleeperUser:
    user_id: str
    username: str
    display_name: str | None


@dataclass(frozen=True)
class SleeperLeague:
    league_id: str
    name: str
    season: int
    total_rosters: int
    scoring_preset: str
    roster_positions: list[str]


@dataclass(frozen=True)
class SleeperRoster:
    roster_id: int
    owner_id: str | None
    co_owners: list[str] = field(default_factory=list)
    players: list[str] = field(default_factory=list)
    starters: list[str] = field(default_factory=list)
    reserve: list[str] = field(default_factory=list)
    taxi: list[str] = field(default_factory=list)

    def is_owned_by(self, user_id: str) -> bool:
        return self.owner_id == user_id or user_id in self.co_owners


@dataclass(frozen=True)
class SleeperTrendingPlayer:
    player_id: str
    count: int


def scoring_preset(scoring_settings: dict[str, Any] | None) -> str:
    """Points per reception -> preset: 1 -> ppr, 0.5 -> half, 0 -> std (nearest for others)."""
    try:
        rec = float((scoring_settings or {}).get("rec") or 0)
    except (TypeError, ValueError):
        rec = 0.0
    if rec >= 0.75:
        return "ppr"
    if rec >= 0.25:
        return "half"
    return "std"


def starting_slots(roster_positions: list[str]) -> list[str]:
    return [slot for slot in roster_positions if slot not in NON_STARTER_SLOTS]


def _league(body: dict[str, Any]) -> SleeperLeague:
    return SleeperLeague(
        league_id=str(body["league_id"]),
        name=body.get("name") or "Sleeper league",
        season=int(body["season"]),
        total_rosters=int(body.get("total_rosters") or 0),
        scoring_preset=scoring_preset(body.get("scoring_settings")),
        roster_positions=list(body.get("roster_positions") or []),
    )


def _ids(values: list[Any] | None) -> list[str]:
    return [str(v) for v in values or [] if v not in (None, "", "0", 0)]


def _roster(body: dict[str, Any]) -> SleeperRoster:
    return SleeperRoster(
        roster_id=int(body["roster_id"]),
        owner_id=str(body["owner_id"]) if body.get("owner_id") else None,
        co_owners=[str(c) for c in body.get("co_owners") or []],
        players=_ids(body.get("players")),
        # Starters keep "0" placeholders so positions line up with the league's lineup slots.
        starters=[str(s) if s not in (None, "") else "0" for s in body.get("starters") or []],
        reserve=_ids(body.get("reserve")),
        taxi=_ids(body.get("taxi")),
    )


class SleeperClient:
    def __init__(self, client: httpx.Client | None = None):
        self._client = client or httpx.Client(timeout=TIMEOUT_SECONDS)

    def close(self) -> None:
        self._client.close()

    def _get(self, path: str) -> Any:
        try:
            response = self._client.get(f"{SLEEPER_API}{path}")
            response.raise_for_status()
            return response.json()
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 404:
                raise SleeperNotFound(path) from exc
            raise SleeperError(f"Sleeper returned {exc.response.status_code}") from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise SleeperError(f"Sleeper request failed: {exc}") from exc

    def get_user(self, username: str) -> SleeperUser:
        body = self._get(f"/user/{username.strip()}")
        if not body or not body.get("user_id"):
            raise SleeperNotFound(f"No Sleeper user named {username!r}")
        return SleeperUser(
            user_id=str(body["user_id"]),
            username=body.get("username") or username,
            display_name=body.get("display_name"),
        )

    def get_leagues(self, user_id: str, season: int) -> list[SleeperLeague]:
        return [_league(b) for b in self._get(f"/user/{user_id}/leagues/nfl/{season}") or []]

    def get_league(self, league_id: str) -> SleeperLeague:
        body = self._get(f"/league/{league_id}")
        if not body:
            raise SleeperNotFound(f"No Sleeper league {league_id}")
        return _league(body)

    def get_rosters(self, league_id: str) -> list[SleeperRoster]:
        return [_roster(b) for b in self._get(f"/league/{league_id}/rosters") or []]

    def get_league_users(self, league_id: str) -> dict[str, dict[str, Any]]:
        """user_id -> user, used for team names (metadata.team_name)."""
        return {str(u["user_id"]): u for u in self._get(f"/league/{league_id}/users") or []}

    def get_trending(
        self,
        kind: TrendingType,
        *,
        lookback_hours: int = 24,
        limit: int = 25,
    ) -> list[SleeperTrendingPlayer]:
        path = (
            f"/players/nfl/trending/{kind}"
            f"?lookback_hours={int(lookback_hours)}&limit={int(limit)}"
        )
        body = self._get(path) or []
        out: list[SleeperTrendingPlayer] = []
        for row in body:
            pid = row.get("player_id")
            if pid in (None, ""):
                continue
            try:
                count = int(row.get("count") or 0)
            except (TypeError, ValueError):
                count = 0
            out.append(SleeperTrendingPlayer(player_id=str(pid), count=count))
        return out
