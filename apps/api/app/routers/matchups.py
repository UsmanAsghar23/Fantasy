from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import ScoringPreset
from app.schemas.matchups import DefenseVsPositionResponse
from app.services import matchups_service

router = APIRouter(prefix="/matchups", tags=["matchups"])


@router.get("/defense-vs-position", response_model=DefenseVsPositionResponse)
def defense_vs_position(
    position: str = Query(..., min_length=1, max_length=5),
    scoring: ScoringPreset = Query("ppr"),
    db: Session = Depends(get_db),
) -> DefenseVsPositionResponse:
    return matchups_service.defense_vs_position(db, position=position, scoring=scoring)
