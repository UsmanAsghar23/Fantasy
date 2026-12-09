from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

TrendingKind = Literal["add", "drop"]


class TrendingPlayer(BaseModel):
    player_id: UUID
    name: str
    position: str | None
    team: str | None
    headshot_url: str | None
    injury_status: str | None
    bye_week: int | None
    count: int = Field(description="Sleeper trending add/drop count")
    season_avg: float | None
    last3_avg: float | None
    next_opponent: str | None
    next_opponent_rank_vs_pos: int | None
    rostered_in_league: bool = False


class TrendingResponse(BaseModel):
    type: TrendingKind
    lookback_hours: int
    season: int
    scoring: str
    attribution: str = "Trending data from Sleeper"
    has_active_league: bool
    items: list[TrendingPlayer]
