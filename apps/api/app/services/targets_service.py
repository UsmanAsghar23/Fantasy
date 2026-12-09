import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.player import Player
from app.models.user import User
from app.models.user_target import UserTarget
from app.schemas.player import PlayerSummary
from app.schemas.team import TargetsResponse
from app.services.player_service import _to_summary


def list_targets(db: Session, user: User) -> TargetsResponse:
    entries = db.scalars(
        select(UserTarget)
        .where(UserTarget.user_id == user.id)
        .options(joinedload(UserTarget.player).joinedload(Player.team))
        .order_by(UserTarget.created_at.desc())
    ).all()
    return TargetsResponse(items=[_to_summary(entry.player) for entry in entries])


def add_target(db: Session, user: User, player_id: uuid.UUID) -> tuple[PlayerSummary, bool]:
    player = db.scalar(
        select(Player).options(joinedload(Player.team)).where(Player.id == player_id)
    )
    if not player:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")

    existing = db.scalar(
        select(UserTarget).where(UserTarget.user_id == user.id, UserTarget.player_id == player_id)
    )
    if existing:
        return _to_summary(player), False

    db.add(UserTarget(id=uuid.uuid4(), user_id=user.id, player_id=player_id))
    db.commit()
    return _to_summary(player), True


def remove_target(db: Session, user: User, player_id: uuid.UUID) -> None:
    entry = db.scalar(
        select(UserTarget).where(UserTarget.user_id == user.id, UserTarget.player_id == player_id)
    )
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player is not a target")
    db.delete(entry)
    db.commit()
