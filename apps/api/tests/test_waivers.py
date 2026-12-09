"""Waivers trending — Sleeper mocked, no network."""

from __future__ import annotations

import uuid

import httpx
import pytest

from app.core.security import create_access_token
from app.models.fantasy_connection import FantasyConnection
from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.team import Team
from app.models.user import User
from app.services import waivers_service
from app.services.platforms.sleeper import SleeperClient
from tests.test_analytics import SEASON


@pytest.fixture(autouse=True)
def _clear_trending_cache():
    waivers_service.clear_trending_cache()
    yield
    waivers_service.clear_trending_cache()


def _auth(db_session):
    user = User(id=uuid.uuid4(), email=f"wav-{uuid.uuid4().hex[:8]}@test.dev")
    db_session.add(user)
    db_session.commit()
    token = create_access_token(user_id=user.id, email=user.email)
    return user, {"Authorization": f"Bearer {token}"}


def _seed(db_session) -> dict[str, Player]:
    team = Team(
        id=uuid.uuid4(),
        external_id="WAV1",
        name="Waiver Team",
        abbreviation="WAV",
        bye_week=9,
    )
    db_session.add(team)
    db_session.flush()
    db_session.add(
        Game(
            game_id=f"{SEASON}_01_WAV_BUF",
            season=SEASON,
            week=1,
            season_type="REG",
            home_team="WAV",
            away_team="BUF",
            home_score=10,
            away_score=7,
        )
    )
    players = {}
    for sid, name, pos, pts in [
        ("TREND-1", "Hot Add", "WR", 14.0),
        ("TREND-2", "Rostered Guy", "RB", 11.0),
        ("TREND-3", "Cold Drop", "TE", 5.0),
    ]:
        p = Player(
            id=uuid.uuid4(),
            team_id=team.id,
            external_id=f"ext-{sid}",
            name=name,
            position=pos,
            sleeper_id=sid,
            is_active=True,
        )
        db_session.add(p)
        players[sid] = p
        db_session.flush()
        db_session.add(
            PlayerGameLog(
                id=uuid.uuid4(),
                player_id=p.id,
                season=SEASON,
                week=1,
                season_type="REG",
                opponent_abbreviation="BUF",
                home_away="H",
                stats={"fpts_ppr": pts},
            )
        )
    db_session.commit()
    return players


def _trending_client(roster_sleeper_ids: list[str] | None = None) -> SleeperClient:
    roster_sleeper_ids = roster_sleeper_ids or ["TREND-2"]

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/trending/add"):
            return httpx.Response(
                200,
                json=[
                    {"player_id": "TREND-1", "count": 42},
                    {"player_id": "TREND-2", "count": 30},
                    {"player_id": "UNKNOWN", "count": 9},
                ],
            )
        if path.endswith("/trending/drop"):
            return httpx.Response(
                200,
                json=[{"player_id": "TREND-3", "count": 18}],
            )
        if "/rosters" in path:
            return httpx.Response(
                200,
                json=[
                    {
                        "roster_id": 1,
                        "owner_id": "u1",
                        "players": roster_sleeper_ids,
                        "starters": [],
                        "reserve": [],
                        "taxi": [],
                    }
                ],
            )
        return httpx.Response(404, json=None)

    return SleeperClient(httpx.Client(transport=httpx.MockTransport(handler)))


def test_trending_maps_players_and_skips_unknown(client, db_session, monkeypatch):
    _seed(db_session)
    monkeypatch.setattr(
        "app.services.waivers_service.SleeperClient",
        lambda: _trending_client(),
    )
    response = client.get("/waivers/trending?type=add")
    assert response.status_code == 200
    body = response.json()
    assert body["attribution"] == "Trending data from Sleeper"
    assert body["type"] == "add"
    assert [i["name"] for i in body["items"]] == ["Hot Add", "Rostered Guy"]
    assert body["items"][0]["count"] == 42
    assert body["has_active_league"] is False


def test_available_only_hides_league_rostered(client, db_session, monkeypatch):
    players = _seed(db_session)
    user, headers = _auth(db_session)
    db_session.add(
        FantasyConnection(
            id=uuid.uuid4(),
            user_id=user.id,
            platform="sleeper",
            platform_user_id="u1",
            league_id="999",
            league_name="Waiver League",
            season=SEASON,
            scoring_preset="ppr",
            roster_positions=["QB", "RB", "WR", "FLEX", "BN"],
            is_active_league=True,
        )
    )
    db_session.commit()

    sid = players["TREND-2"].sleeper_id
    monkeypatch.setattr(
        "app.services.waivers_service.SleeperClient",
        lambda: _trending_client(roster_sleeper_ids=[sid]),
    )

    all_items = client.get("/waivers/trending?type=add", headers=headers).json()
    assert {i["name"] for i in all_items["items"]} == {"Hot Add", "Rostered Guy"}
    rostered = next(i for i in all_items["items"] if i["name"] == "Rostered Guy")
    assert rostered["rostered_in_league"] is True
    assert all_items["has_active_league"] is True

    available = client.get(
        "/waivers/trending?type=add&available_only=true", headers=headers
    ).json()
    assert [i["name"] for i in available["items"]] == ["Hot Add"]
