from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

Position = Literal["QB", "RB", "WR", "TE", "K", "DST"]


class PlayerSummary(BaseModel):
    id: UUID
    name: str
    position: str | None
    team_abbreviation: str | None
    status: str | None
    headshot_url: str | None
    injury_status: str | None
    bye_week: int | None

    model_config = {"from_attributes": True}


class SeasonStatOut(BaseModel):
    season: int
    games_played: int
    stats: dict

    model_config = {"from_attributes": True}


class GameLogOut(BaseModel):
    season: int
    week: int
    season_type: str
    opponent_abbreviation: str | None
    home_away: str | None
    stats: dict

    model_config = {"from_attributes": True}


class PlayerDetail(PlayerSummary):
    external_id: str
    season_stats: list[SeasonStatOut]
    recent_game_logs: list[GameLogOut]


class PlayerListResponse(BaseModel):
    items: list[PlayerSummary]
    total: int
    page: int = Field(ge=1)
    page_size: int = Field(ge=1, le=100)
