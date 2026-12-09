"""Sleeper's full NFL player map, cached on disk so it is fetched at most once per day."""

import json
import logging
import re
from datetime import date
from pathlib import Path
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

SLEEPER_PLAYERS_URL = "https://api.sleeper.app/v1/players/nfl"
CACHE_PREFIX = "sleeper_players_"

# nflverse abbreviation -> Sleeper abbreviation, where they differ.
SLEEPER_TEAM_CODES = {"LA": "LAR"}

_SUFFIXES = {"jr", "sr", "ii", "iii", "iv", "v"}


def sleeper_team(abbr: str | None) -> str | None:
    if not abbr:
        return None
    return SLEEPER_TEAM_CODES.get(abbr, abbr)


def normalize_name(name: str | None) -> str:
    words = re.sub(r"[^a-z0-9 ]", "", (name or "").lower().replace("-", " ")).split()
    return "".join(w for w in words if w not in _SUFFIXES)


def load_sleeper_players(
    *,
    cache_dir: Path | None = None,
    today: date | None = None,
    client: httpx.Client | None = None,
) -> dict[str, dict[str, Any]] | None:
    cache_dir = Path(cache_dir or settings.sync_cache_dir)
    today = today or date.today()
    path = cache_dir / f"{CACHE_PREFIX}{today.isoformat()}.json"
    if path.exists():
        return json.loads(path.read_text())

    try:
        if client is None:
            with httpx.Client(timeout=60) as owned:
                response = owned.get(SLEEPER_PLAYERS_URL)
        else:
            response = client.get(SLEEPER_PLAYERS_URL, timeout=60)
        response.raise_for_status()
        players = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Sleeper players unavailable (%s); skipping Sleeper backfill", exc)
        return None

    cache_dir.mkdir(parents=True, exist_ok=True)
    for old in cache_dir.glob(f"{CACHE_PREFIX}*.json"):
        old.unlink()
    path.write_text(json.dumps(players))
    return players
