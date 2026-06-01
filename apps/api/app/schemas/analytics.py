from datetime import date
from uuid import UUID

from pydantic import BaseModel, Field


class GameTrendPoint(BaseModel):
    game_date: date
    opponent_abbreviation: str | None
    value: float


class PlayerAnalytics(BaseModel):
    player_id: UUID
    sport: str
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
        description="Percentile vs same sport/position (0-100)",
    )
    position_rank: int | None = None
    position_total: int | None = None
    chart_points: list[GameTrendPoint]
