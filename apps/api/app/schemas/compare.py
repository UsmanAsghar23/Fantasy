from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

CompareMetric = Literal[
    "fpts_ppr",
    "fpts_half",
    "fpts_std",
    "targets",
    "receptions",
    "receiving_yards",
    "carries",
    "rushing_yards",
    "passing_yards",
    "passing_tds",
    "rushing_tds",
    "receiving_tds",
    "fg_made",
]

WeekStatus = Literal["played", "bye", "dnp", "upcoming"]


class ComparePoint(BaseModel):
    week: int
    value: float | None = Field(description="Null unless played (or the stat doesn't apply)")
    opponent: str | None
    home_away: str | None = None
    status: WeekStatus


class ComparePlayer(BaseModel):
    player_id: UUID
    name: str
    position: str | None
    team: str | None
    headshot_url: str | None
    bye_week: int | None
    injury_status: str | None
    points: list[ComparePoint]
    season_avg: float | None = Field(description="Per played game, whole season")
    last3_avg: float | None = Field(description="Last 3 played games of the season")
    position_rank: int | None
    position_total: int | None
    next_opponent: str | None
    next_opponent_rank_vs_pos: int | None = Field(
        description="Next opponent's rank vs this position (1 = fewest points allowed)",
    )


class PlayerComparison(BaseModel):
    season: int
    current_season: int
    metric: CompareMetric
    metric_label: str
    weeks: list[int]
    players: list[ComparePlayer]
