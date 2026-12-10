from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=24)
    player_ids: list[UUID] = Field(default_factory=list, max_length=4)


class AiKeyRequest(BaseModel):
    api_key: str = Field(min_length=10, max_length=300)
