from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.deps.auth import get_optional_user
from app.models.user import User
from app.schemas.waivers import TrendingResponse
from app.services import waivers_service

router = APIRouter(prefix="/waivers", tags=["waivers"])


@router.get("/trending", response_model=TrendingResponse)
def trending(
    type: Literal["add", "drop"] = Query("add"),
    lookback_hours: int = Query(24, ge=1, le=168),
    limit: int = Query(25, ge=1, le=50),
    available_only: bool = Query(
        False,
        description="When signed in with an active league, hide players already rostered",
    ),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> TrendingResponse:
    return waivers_service.trending(
        db,
        current_user,
        kind=type,
        lookback_hours=lookback_hours,
        limit=limit,
        available_only=available_only,
    )
