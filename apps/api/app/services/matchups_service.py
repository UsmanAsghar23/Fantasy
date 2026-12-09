"""Defense-vs-position rankings for matchup context."""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.defense_vs_position import DefenseVsPosition
from app.schemas.auth import ScoringPreset
from app.schemas.matchups import DefenseVsPositionResponse, DefenseVsPositionRow
from app.services.season import current_season

ALLOWED_POSITIONS: set[str] = {"QB", "RB", "WR", "TE", "K"}


def defense_vs_position(
    db: Session,
    *,
    position: str,
    scoring: ScoringPreset = "ppr",
) -> DefenseVsPositionResponse:
    pos = position.upper()
    if pos not in ALLOWED_POSITIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"position must be one of {sorted(ALLOWED_POSITIONS)}",
        )
    season = current_season(db)
    rows = db.scalars(
        select(DefenseVsPosition)
        .where(DefenseVsPosition.season == season, DefenseVsPosition.position == pos)
        .order_by(getattr(DefenseVsPosition, f"rank_{scoring}"))
    ).all()
    return DefenseVsPositionResponse(
        season=season,
        position=pos,  # type: ignore[arg-type]
        scoring=scoring,
        teams=[
            DefenseVsPositionRow(
                team=row.team,
                position=row.position,
                games=row.games,
                fpts_allowed=round(float(getattr(row, f"fpts_allowed_{scoring}")), 2),
                rank=int(getattr(row, f"rank_{scoring}")),
            )
            for row in rows
        ],
    )


def position_league_avg_allowed(
    db: Session,
    *,
    season: int,
    position: str,
    scoring: ScoringPreset,
) -> float | None:
    """Mean fpts allowed to `position` across all defenses this season."""
    if position not in ALLOWED_POSITIONS:
        return None
    fpts_col = getattr(DefenseVsPosition, f"fpts_allowed_{scoring}")
    values = list(
        db.scalars(
            select(fpts_col).where(
                DefenseVsPosition.season == season,
                DefenseVsPosition.position == position,
            )
        ).all()
    )
    if not values:
        return None
    return sum(float(v) for v in values) / len(values)
