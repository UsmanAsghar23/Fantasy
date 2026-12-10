"""Grounded start/sit AI chat powered by Google Gemini."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.crypto import EncryptionNotConfigured, decrypt_secret
from app.models.user import User
from app.schemas.ai import ChatMessage
from app.schemas.team import TeamPlayer
from app.services import analytics_service, team_service

MAX_HISTORY_TURNS = 12
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"

SYSTEM_PROMPT = """You are the Fantasy Analytics start/sit advisor.
Help the manager decide who to start or sit this week using ONLY the JSON data below.

Rules:
- Be concise, direct, and actionable. Lead with a clear recommendation ("Start X over Y"),
  then back it up with the numbers.
- Cite exact numbers: season_avg, last3_avg, start_sit_score, next_opponent,
  opp_rank_vs_pos (1 = toughest defense, 32 = easiest), injury_status, and bye_week.
- Respect lineup slot eligibility (FLEX = RB/WR/TE, SUPER_FLEX = QB/RB/WR/TE).
- Never invent stats, matchups, injuries, or news not in the context. If a player is
  missing from the data, say so clearly.
- Keep responses brief (short paragraphs or bullet points)."""


def _serialize_team_player(p: TeamPlayer) -> dict[str, Any]:
    return {
        "name": p.name,
        "position": p.position,
        "team": p.team,
        "slot": p.lineup_slot or p.slot,
        "injury_status": p.injury_status,
        "bye_week": p.bye_week,
        "season_avg": p.season_avg,
        "last3_avg": p.last3_avg,
        "start_sit_score": p.start_sit_score,
        "next_opponent": p.next_opponent,
        "home_away": p.next_opponent_home_away,
        "opp_rank_vs_pos": p.next_opponent_rank_vs_pos,
    }


def build_chat_context(
    db: Session,
    user: User,
    player_ids: list[UUID] | None = None,
) -> dict[str, Any]:
    """Assemble compact JSON context from the user's synced roster and any focused players."""
    context: dict[str, Any] = {}

    my_team = team_service.get_my_team(db, user)
    if my_team.connection:
        conn = my_team.connection
        context["league"] = {
            "name": conn.league_name,
            "team_name": conn.team_name,
            "platform": conn.platform,
            "scoring_preset": conn.scoring_preset,
        }
        context["starters"] = [_serialize_team_player(p) for p in my_team.starters]
        context["bench"] = [_serialize_team_player(p) for p in my_team.bench]
        if my_team.ir:
            context["ir"] = [_serialize_team_player(p) for p in my_team.ir]
        if my_team.start_sit:
            context["start_sit_suggestions"] = [
                {
                    "slot": s.lineup_slot,
                    "start": s.bench_name,
                    "over": s.starter_name,
                    "bench_score": s.bench_score,
                    "starter_score": s.starter_score,
                    "margin_pct": s.margin_pct,
                    "message": s.message,
                }
                for s in my_team.start_sit
            ]
    else:
        context["league"] = None

    if player_ids:
        focused: list[dict[str, Any]] = []
        for pid in player_ids[:4]:
            try:
                analytics = analytics_service.get_player_analytics(db, pid, last_n=5, chart_games=5)
                focused.append(
                    {
                        "name": analytics.player_name,
                        "position": analytics.position,
                        "metric": analytics.metric_label,
                        "season_avg": analytics.season_average_per_game,
                        "last5_avg": analytics.rolling_average,
                        "trend_vs_season": analytics.trend_vs_season,
                        "position_rank": analytics.position_rank,
                        "position_total": analytics.position_total,
                        "next_opponent": (
                            {
                                "week": analytics.next_opponent.week,
                                "team": analytics.next_opponent.abbreviation,
                                "home_away": analytics.next_opponent.home_away,
                                "defense_rank": analytics.next_opponent.defense_rank,
                                "defense_fpts": analytics.next_opponent.defense_fpts_allowed,
                            }
                            if analytics.next_opponent
                            else None
                        ),
                    }
                )
            except HTTPException:
                continue
        if focused:
            context["focused_players"] = focused

    return context


def _build_system_prompt(context: dict[str, Any]) -> str:
    return f"{SYSTEM_PROMPT}\n\nContext (JSON):\n{json.dumps(context, default=str)}"


def resolve_api_key(user: User) -> str:
    api_key: str | None = None
    if user.ai_api_key_encrypted:
        try:
            api_key = decrypt_secret(user.ai_api_key_encrypted)
        except EncryptionNotConfigured as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from exc
    if not api_key:
        api_key = (settings.gemini_api_key or "").strip() or None
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add your Google Gemini API key in the AI chat drawer to use Start/Sit AI.",
        )
    return api_key


async def _stream_gemini_text(
    api_key: str,
    system_prompt: str,
    messages: list[ChatMessage],
) -> AsyncIterator[str]:
    url = f"{GEMINI_API_BASE}/models/{settings.gemini_model}:streamGenerateContent"
    contents = [
        {
            "role": "model" if m.role == "assistant" else "user",
            "parts": [{"text": m.content}],
        }
        for m in messages[-MAX_HISTORY_TURNS:]
    ]
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"maxOutputTokens": 1024},
    }

    async with httpx.AsyncClient(timeout=60.0) as client:
        async with client.stream(
            "POST",
            url,
            params={"alt": "sse"},
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            json=payload,
        ) as resp:
            if resp.status_code >= 400:
                body = (await resp.aread()).decode("utf-8", errors="ignore")
                try:
                    err_msg = json.loads(body).get("error", {}).get("message") or body
                except Exception:  # noqa: BLE001
                    err_msg = body or resp.reason_phrase
                raise RuntimeError(f"Gemini API error ({resp.status_code}): {err_msg}")

            async for line in resp.aiter_lines():
                if not line.startswith("data: "):
                    continue
                chunk = json.loads(line[6:])
                for candidate in chunk.get("candidates", []):
                    for part in candidate.get("content", {}).get("parts", []):
                        text = part.get("text")
                        if text:
                            yield text


async def stream_chat_events(
    db: Session,
    user: User,
    messages: list[ChatMessage],
    player_ids: list[UUID] | None = None,
) -> AsyncIterator[str]:
    """Yield Server-Sent Events (`data: {...}\\n\\n`) streamed from Gemini."""
    api_key = resolve_api_key(user)
    context = build_chat_context(db, user, player_ids=player_ids)
    system_prompt = _build_system_prompt(context)

    try:
        async for text in _stream_gemini_text(api_key, system_prompt, messages):
            payload = json.dumps({"type": "delta", "text": text})
            yield f"data: {payload}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"
    except Exception as exc:  # noqa: BLE001
        payload = json.dumps({"type": "error", "message": str(exc)})
        yield f"data: {payload}\n\n"
