import math
import uuid
from collections.abc import Iterable, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.defense_vs_position import DefenseVsPosition
from app.models.game import Game
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.models.team import Team

BATCH_SIZE = 1000


def require_columns(df: Any, columns: Iterable[str], source: str) -> None:
    missing = [c for c in columns if c not in df.columns]
    if missing:
        raise RuntimeError(
            f"nflverse {source} is missing columns {missing}. "
            f"Available columns: {sorted(df.columns)}"
        )


def clean_stats(row: dict[str, Any], exclude: set[str]) -> dict[str, Any]:
    """JSON-safe stats: drop excluded keys, nulls and non-finite floats."""
    out: dict[str, Any] = {}
    for key, value in row.items():
        if key in exclude or value is None:
            continue
        if isinstance(value, float) and not math.isfinite(value):
            continue
        out[key] = value
    return out


def upsert_team(
    db: Session,
    *,
    external_id: str,
    name: str,
    abbreviation: str,
    bye_week: int | None,
) -> Team:
    team = db.scalar(select(Team).where(Team.external_id == external_id))
    if team:
        team.name = name
        team.abbreviation = abbreviation.upper()
        team.bye_week = bye_week
    else:
        team = Team(
            id=uuid.uuid4(),
            external_id=external_id,
            name=name,
            abbreviation=abbreviation.upper(),
            bye_week=bye_week,
        )
        db.add(team)
    db.flush()
    return team


def _upsert(
    db: Session,
    model: type,
    rows: Sequence[dict[str, Any]],
    *,
    conflict: Sequence[str],
    update: Sequence[str],
) -> int:
    for start in range(0, len(rows), BATCH_SIZE):
        batch = rows[start : start + BATCH_SIZE]
        stmt = insert(model).values(list(batch))
        stmt = stmt.on_conflict_do_update(
            index_elements=list(conflict),
            set_={col: stmt.excluded[col] for col in update},
        )
        db.execute(stmt)
    return len(rows)


def upsert_game_logs(db: Session, rows: Sequence[dict[str, Any]]) -> int:
    """Insert or update weekly logs keyed by (player_id, season, week)."""
    rows = [{"id": uuid.uuid4(), **row} for row in rows]
    return _upsert(
        db,
        PlayerGameLog,
        rows,
        conflict=("player_id", "season", "week"),
        update=(
            "season_type",
            "game_id",
            "home_away",
            "opponent_team_id",
            "opponent_abbreviation",
            "stats",
        ),
    )


def _fpts_ppr_from_stats(stats: Any) -> float | None:
    if not isinstance(stats, dict):
        return None
    value = stats.get("fpts_ppr")
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def upsert_season_stats(db: Session, rows: Sequence[dict[str, Any]]) -> int:
    prepared: list[dict[str, Any]] = []
    for row in rows:
        stats = row.get("stats") or {}
        prepared.append(
            {
                "id": uuid.uuid4(),
                **row,
                "fpts_ppr": row.get("fpts_ppr", _fpts_ppr_from_stats(stats)),
            }
        )
    return _upsert(
        db,
        PlayerSeasonStat,
        prepared,
        conflict=("player_id", "season"),
        update=("games_played", "stats", "fpts_ppr"),
    )


def upsert_games(db: Session, rows: Sequence[dict[str, Any]]) -> int:
    return _upsert(
        db,
        Game,
        rows,
        conflict=("game_id",),
        update=(
            "season",
            "week",
            "season_type",
            "home_team",
            "away_team",
            "kickoff",
            "home_score",
            "away_score",
        ),
    )


def upsert_defense_vs_position(db: Session, rows: Sequence[dict[str, Any]]) -> int:
    return _upsert(
        db,
        DefenseVsPosition,
        rows,
        conflict=("season", "team", "position"),
        update=(
            "games",
            "fpts_allowed_ppr",
            "fpts_allowed_half",
            "fpts_allowed_std",
            "rank_ppr",
            "rank_half",
            "rank_std",
        ),
    )
