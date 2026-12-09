import uuid

from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

ROSTER_SLOTS = ("starter", "bench", "ir", "taxi")


class RosterEntry(Base):
    __tablename__ = "roster_entries"
    __table_args__ = (
        UniqueConstraint("connection_id", "player_id", name="uq_roster_entries_connection_player"),
        CheckConstraint(
            "slot IN ('starter', 'bench', 'ir', 'taxi')", name="ck_roster_entries_slot"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    connection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fantasy_connections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    player_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("players.id", ondelete="CASCADE"), nullable=False
    )
    slot: Mapped[str] = mapped_column(String(8), nullable=False)
    lineup_slot: Mapped[str | None] = mapped_column(String(16), nullable=True)

    connection: Mapped["FantasyConnection"] = relationship(back_populates="roster_entries")
    player: Mapped["Player"] = relationship()
