from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.auth import ScoringPreset

MatchupPosition = Literal["QB", "RB", "WR", "TE", "K"]


class DefenseVsPositionRow(BaseModel):
    team: str
    position: str
    games: int
    fpts_allowed: float
    rank: int = Field(description="1 = fewest fantasy points allowed (toughest)")


class DefenseVsPositionResponse(BaseModel):
    season: int
    position: MatchupPosition
    scoring: ScoringPreset
    teams: list[DefenseVsPositionRow]
