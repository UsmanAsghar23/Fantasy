from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class GameTrendPoint(BaseModel):
    season: int
    week: int
    opponent: str | None
    value: float


class NextOpponent(BaseModel):
    abbreviation: str
    week: int
    home_away: str = Field(description="H or A, from this player's side")
    kickoff: datetime | None
    defense_rank: int | None = Field(
        description="Opponent's rank vs this position (1 = fewest fantasy points allowed)",
    )
    defense_fpts_allowed: float | None = Field(
        description="Fantasy points per game the opponent allows to this position",
    )
    rank_total: int | None


class PlayerAnalytics(BaseModel):
    player_id: UUID
    position: str | None
    metric_key: str
    metric_label: str
    last_n_games: int = Field(description="Window used for rolling average")
    rolling_average: float | None
    season_average_per_game: float | None
    trend_vs_season: float | None = Field(
        description="Rolling avg minus season per-game avg (positive = recent uptick)",
    )
    position_percentile: float | None = Field(
        description="Percentile vs active players at the same position (0-100)",
    )
    position_rank: int | None = None
    position_total: int | None = None
    chart_points: list[GameTrendPoint]
    next_opponent: NextOpponent | None = None
