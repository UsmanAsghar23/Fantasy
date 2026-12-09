from sqlalchemy import Float, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DefenseVsPosition(Base):
    """Fantasy points a defense allows per game to one position (rank 1 = fewest allowed)."""

    __tablename__ = "defense_vs_position"
    __table_args__ = (
        UniqueConstraint(
            "season", "team", "position", name="uq_defense_vs_position_season_team_position"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    season: Mapped[int] = mapped_column(Integer, nullable=False)
    team: Mapped[str] = mapped_column(String(10), nullable=False)
    position: Mapped[str] = mapped_column(String(5), nullable=False)
    games: Mapped[int] = mapped_column(Integer, nullable=False)
    fpts_allowed_ppr: Mapped[float] = mapped_column(Float, nullable=False)
    fpts_allowed_half: Mapped[float] = mapped_column(Float, nullable=False)
    fpts_allowed_std: Mapped[float] = mapped_column(Float, nullable=False)
    rank_ppr: Mapped[int] = mapped_column(Integer, nullable=False)
    rank_half: Mapped[int] = mapped_column(Integer, nullable=False)
    rank_std: Mapped[int] = mapped_column(Integer, nullable=False)
