from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

ScoringPreset = Literal["ppr", "half", "std"]


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(description="Google OAuth ID token from the client")


class UserOut(BaseModel):
    id: UUID
    email: str
    name: str | None
    oauth_provider: str | None
    default_scoring: ScoringPreset = Field(
        default="ppr",
        description="Scoring preset of the active fantasy connection; ppr when there is none",
    )
    has_ai_key: bool = Field(
        default=False,
        description="Whether the user has saved their own Gemini API key",
    )

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
