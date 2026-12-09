import uuid

from sqlalchemy import Boolean, ForeignKey, Index, String, UniqueConstraint, true
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (
        UniqueConstraint("external_id", name="uq_players_external_id"),
        Index("ix_players_name", "name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("teams.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    external_id: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    position: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    sleeper_id: Mapped[str | None] = mapped_column(String(32), unique=True, index=True)
    espn_id: Mapped[str | None] = mapped_column(String(32), unique=True, index=True)
    yahoo_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    headshot_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    injury_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true(), index=True
    )

    team: Mapped["Team | None"] = relationship(back_populates="players")
    season_stats: Mapped[list["PlayerSeasonStat"]] = relationship(
        back_populates="player",
        cascade="all, delete-orphan",
    )
    game_logs: Mapped[list["PlayerGameLog"]] = relationship(
        back_populates="player",
        cascade="all, delete-orphan",
    )
    watchlist_entries: Mapped[list["UserWatchlist"]] = relationship(
        back_populates="player",
        cascade="all, delete-orphan",
    )
