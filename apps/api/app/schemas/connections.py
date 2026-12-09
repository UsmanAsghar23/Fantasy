from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.auth import ScoringPreset

SleeperUsername = Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.\-]+$")]


class SleeperLookupRequest(BaseModel):
    username: SleeperUsername


class SleeperLeagueOption(BaseModel):
    league_id: str
    name: str
    size: int
    scoring_preset: ScoringPreset
    season: int


class SleeperLookupResponse(BaseModel):
    username: str
    display_name: str | None
    season: int
    leagues: list[SleeperLeagueOption]


class SleeperConnectRequest(BaseModel):
    username: SleeperUsername
    league_id: str = Field(min_length=1, max_length=64, pattern=r"^\d+$")


class ConnectionOut(BaseModel):
    """A connected league. Never includes stored credentials."""

    id: UUID
    platform: str
    platform_username: str | None
    league_id: str
    league_name: str | None
    season: int
    team_name: str | None
    scoring_preset: ScoringPreset
    roster_positions: list[str]
    is_active_league: bool
    last_synced_at: datetime | None
    created_at: datetime
    roster_size: int


class SyncResult(BaseModel):
    connection: ConnectionOut
    rostered: int = Field(description="Roster players matched to our player database")
    unmatched_player_ids: list[str] = Field(
        description="Platform player ids we couldn't match (e.g. IDP or retired players)",
    )
