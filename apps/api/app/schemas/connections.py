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


class EspnCredentials(BaseModel):
    """Optional cookies for private ESPN leagues. Never echoed back from the API."""

    espn_s2: str | None = Field(default=None, max_length=4096)
    swid: str | None = Field(default=None, max_length=128)


class EspnTeamsRequest(EspnCredentials):
    league_id: str = Field(min_length=1, max_length=64, pattern=r"^\d+$")
    season: int | None = Field(
        default=None, ge=1999, le=2100, description="Defaults to the synced current season"
    )


class EspnTeamOption(BaseModel):
    team_id: str
    name: str


class EspnTeamsResponse(BaseModel):
    league_id: str
    league_name: str
    season: int
    teams: list[EspnTeamOption]


class EspnConnectRequest(EspnCredentials):
    league_id: str = Field(min_length=1, max_length=64, pattern=r"^\d+$")
    team_id: str = Field(min_length=1, max_length=64, pattern=r"^\d+$")
    season: int | None = Field(
        default=None, ge=1999, le=2100, description="Defaults to the synced current season"
    )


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
    needs_reauth: bool = False
    last_synced_at: datetime | None
    created_at: datetime
    roster_size: int


class SyncResult(BaseModel):
    connection: ConnectionOut
    rostered: int = Field(description="Roster players matched to our player database")
    unmatched_player_ids: list[str] = Field(
        description="Platform player ids we couldn't match (e.g. IDP or retired players)",
    )
