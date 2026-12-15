import json
import uuid

from app.core.config import settings
from app.core.security import create_access_token
from app.models.user import User
from app.services import ai_service


def _auth_headers(db_session) -> tuple[User, dict[str, str]]:
    user = User(id=uuid.uuid4(), email=f"ai-{uuid.uuid4().hex[:8]}@test.dev")
    db_session.add(user)
    db_session.flush()
    token = create_access_token(user_id=user.id, email=user.email)
    return user, {"Authorization": f"Bearer {token}"}


def test_ai_chat_requires_auth(client):
    response = client.post(
        "/ai/chat",
        json={"messages": [{"role": "user", "content": "Who should I start?"}]},
    )
    assert response.status_code == 401


def test_ai_chat_returns_400_when_no_key(client, db_session, monkeypatch):
    _, headers = _auth_headers(db_session)
    monkeypatch.setattr(settings, "gemini_api_key", "")
    response = client.post(
        "/ai/chat",
        headers=headers,
        json={"messages": [{"role": "user", "content": "Who should I start?"}]},
    )
    assert response.status_code == 400
    assert "Gemini API key" in response.json()["detail"]


def test_build_chat_context_without_league(db_session):
    user, _ = _auth_headers(db_session)
    ctx = ai_service.build_chat_context(db_session, user)
    assert ctx["league"] is None
    assert "starters" not in ctx


def test_ai_chat_streams_sse_deltas(client, db_session, monkeypatch):
    _, headers = _auth_headers(db_session)
    monkeypatch.setattr(settings, "gemini_api_key", "AIzaTestKey123456")

    async def fake_stream(api_key, system_prompt, messages):
        assert api_key == "AIzaTestKey123456"
        assert messages[-1].content == "Who should I start?"
        yield "Start "
        yield "Gibbs."

    monkeypatch.setattr(ai_service, "_stream_gemini_text", fake_stream)

    response = client.post(
        "/ai/chat",
        headers=headers,
        json={"messages": [{"role": "user", "content": "Who should I start?"}]},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    assert events == [
        {"type": "delta", "text": "Start "},
        {"type": "delta", "text": "Gibbs."},
        {"type": "done"},
    ]
