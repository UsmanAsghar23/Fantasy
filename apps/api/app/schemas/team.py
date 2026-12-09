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
    next_opponent_fpts_allowed: float | None = None
    start_sit_score: float | None = None
    start_sit_last3: float | None = None
    start_sit_season: float | None = None
    start_sit_matchup_adj: float | None = None


class StartSitSuggestionOut(BaseModel):
    bench_player_id: UUID
    bench_name: str
    starter_player_id: UUID
    starter_name: str
    lineup_slot: str
    bench_score: float
    starter_score: float
    margin_pct: float
    message: str
    bench_last3: float
    bench_season: float
    bench_matchup_adj: float
    starter_last3: float
    starter_season: float
    starter_matchup_adj: float


class MyTeam(BaseModel):
    connection: ConnectionOut | None
    metric: str
    starters: list[TeamPlayer]
    bench: list[TeamPlayer]
    ir: list[TeamPlayer]
    taxi: list[TeamPlayer]
    start_sit: list[StartSitSuggestionOut] = Field(default_factory=list)
    start_sit_disclaimer: str = (
        "Start/sit scores are a guide, not a projection "
        "(0.5×last3 + 0.3×season + 0.2×matchup-adjusted)."
    )


class TargetsResponse(BaseModel):
    items: list[PlayerSummary]
