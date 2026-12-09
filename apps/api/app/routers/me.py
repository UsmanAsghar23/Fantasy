from uuid import UUID

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.deps.auth import get_current_user
from app.models.user import User
from app.schemas.player import PlayerSummary
from app.schemas.team import MyTeam, TargetsResponse
from app.services import targets_service, team_service

router = APIRouter(prefix="/me", tags=["me"])


@router.get("/team", response_model=MyTeam)
def my_team(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MyTeam:
    return team_service.get_my_team(db, current_user)


@router.get("/targets", response_model=TargetsResponse)
def list_targets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TargetsResponse:
    return targets_service.list_targets(db, current_user)


@router.post("/targets/{player_id}", response_model=PlayerSummary)
def add_target(
    player_id: UUID,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PlayerSummary:
    summary, created = targets_service.add_target(db, current_user, player_id)
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return summary


@router.delete("/targets/{player_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_target(
    player_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    targets_service.remove_target(db, current_user, player_id)
