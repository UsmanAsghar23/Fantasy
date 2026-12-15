"""Current NFL season/week resolution (Sleeper state, with a calendar fallback)."""

import logging
import time
from dataclasses import dataclass
from datetime import date

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.game import Game

logger = logging.getLogger(__name__)

SLEEPER_STATE_URL = "https://api.sleeper.app/v1/state/nfl"
CACHE_SECONDS = 60 * 60

_SEASON_TYPES = {"regular": "REG", "post": "POST", "pre": "PRE", "off": "OFF"}


@dataclass(frozen=True)
class NflState:
    season: int
    week: int | None
    season_type: str


_cache: tuple[float, NflState] | None = None


def fallback_state(today: date | None = None) -> NflState:
    today = today or date.today()
    season = today.year if today.month >= 9 else today.year - 1
    return NflState(season=season, week=None, season_type="REG")


def _parse_state(body: dict) -> NflState:
    season = int(body["season"])
    week = body.get("week")
    season_type = _SEASON_TYPES.get(str(body.get("season_type", "")).lower(), "REG")
    return NflState(season=season, week=int(week) if week else None, season_type=season_type)


def get_nfl_state(client: httpx.Client | None = None, *, use_cache: bool = True) -> NflState:
    global _cache
    if use_cache and _cache and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]

    try:
        if client is None:
            with httpx.Client(timeout=10) as owned:
                response = owned.get(SLEEPER_STATE_URL)
        else:
            response = client.get(SLEEPER_STATE_URL, timeout=10)
        response.raise_for_status()
        state = _parse_state(response.json())
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        logger.warning("Sleeper state unavailable (%s); using calendar fallback", exc)
        return fallback_state()

    _cache = (time.monotonic(), state)
    return state


def clear_cache() -> None:
    global _cache, _db_season_cache
    _cache = None
    _db_season_cache = None


def seasons_to_sync(state: NflState | None = None) -> list[int]:
    current = (state or get_nfl_state()).season
    return [current, current - 1]


_DB_SEASON_CACHE_SECONDS = 60 * 10
_db_season_cache: tuple[float, int] | None = None


def current_season(db: Session) -> int:
    """Latest synced season, so request handlers never call Sleeper."""
    global _db_season_cache
    if _db_season_cache and time.monotonic() - _db_season_cache[0] < _DB_SEASON_CACHE_SECONDS:
        return _db_season_cache[1]

    season = db.scalar(select(func.max(Game.season))) or fallback_state().season
    _db_season_cache = (time.monotonic(), season)
    return season
