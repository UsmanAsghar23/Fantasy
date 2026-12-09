from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.connections import ConnectionOut
from app.schemas.player import PlayerSummary


class TeamPlayer(BaseModel):
    player_id: UUID
    name: str
    position: str | None
    team: str | None
    headshot_url: str | None
    injury_status: str | None
    bye_week: int | None
    slot: str
    lineup_slot: str | None
    season_avg: float | None = Field(description="Per played game, in the league's scoring")
    last3_avg: float | None
    next_opponent: str | None
    next_opponent_home_away: str | None
    next_opponent_week: int | None
    next_opponent_rank_vs_pos: int | None = Field(
        description="Next opponent's rank vs this position (1 = fewest points allowed)",
    )


class MyTeam(BaseModel):
    connection: ConnectionOut | None
    metric: str
    starters: list[TeamPlayer]
    bench: list[TeamPlayer]
    ir: list[TeamPlayer]
    taxi: list[TeamPlayer]


class TargetsResponse(BaseModel):
    items: list[PlayerSummary]
