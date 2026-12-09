import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class FantasyConnection(Base):
    """A user's team in one fantasy league (Sleeper now, ESPN later)."""

    __tablename__ = "fantasy_connections"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "platform", "league_id", "season", name="uq_fantasy_connections_league"
        ),
        CheckConstraint("platform IN ('sleeper', 'espn')", name="ck_fantasy_connections_platform"),
        CheckConstraint(
            "scoring_preset IN ('ppr', 'half', 'std')", name="ck_fantasy_connections_scoring"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    platform: Mapped[str] = mapped_column(String(16), nullable=False)
    platform_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    platform_username: Mapped[str | None] = mapped_column(String(255), nullable=True)
    league_id: Mapped[str] = mapped_column(String(64), nullable=False)
    league_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    season: Mapped[int] = mapped_column(Integer, nullable=False)
    team_external_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    team_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    scoring_preset: Mapped[str] = mapped_column(
        String(8), nullable=False, default="ppr", server_default="ppr"
    )
    roster_positions: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    is_active_league: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    needs_reauth: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    espn_s2_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    swid_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="connections")
    roster_entries: Mapped[list["RosterEntry"]] = relationship(
        back_populates="connection",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
