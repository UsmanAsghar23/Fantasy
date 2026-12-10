"""Helpers for shaping UserOut (default scoring from the active league)."""

from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.auth import ScoringPreset, UserOut
from app.services.connections_service import active_connection


def user_out(db: Session, user: User) -> UserOut:
    connection = active_connection(db, user.id)
    scoring: ScoringPreset = "ppr"
    if connection and connection.scoring_preset in ("ppr", "half", "std"):
        scoring = connection.scoring_preset  # type: ignore[assignment]
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        oauth_provider=user.oauth_provider,
        default_scoring=scoring,
        has_ai_key=bool(user.ai_api_key_encrypted),
    )
