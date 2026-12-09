import uuid

import httpx

from app.core.security import create_access_token
from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.team import Team
from app.models.user import User
from app.services.platforms.sleeper import SleeperClient
from tests import sleeper_fixtures as fix
from tests.test_analytics import SEASON


def _auth(client, db_session, email: str | None = None):
    user = User(id=uuid.uuid4(), email=email or f"conn-{uuid.uuid4().hex[:8]}@test.dev")
    db_session.add(user)
    db_session.commit()
    token = create_access_token(user_id=user.id, email=user.email)
    return user, {"Authorization": f"Bearer {token}"}


def _sleeper_http(extra: dict | None = None) -> httpx.Client:
    routes = {
        "/v1/user/testowner": fix.USER,
        "/v1/user/111/leagues/nfl/2040": fix.LEAGUES,
        "/v1/league/999": fix.LEAGUE,
        "/v1/league/999/rosters": fix.ROSTERS,
        "/v1/league/999/users": fix.LEAGUE_USERS,
        "/v1/league/888": fix.HALF_PPR_LEAGUE,
        "/v1/league/888/rosters": [
            {**fix.ROSTERS[0], "roster_id": 7},
            fix.ROSTERS[1],
        ],
        "/v1/league/888/users": fix.LEAGUE_USERS,
        "/v1/user/111/leagues/nfl/888": [fix.HALF_PPR_LEAGUE],
    }
    if extra:
        routes.update(extra)

    def handler(request: httpx.Request) -> httpx.Response:
        body = routes.get(request.url.path)
        path = request.url.path
        if body is None and path.startswith("/v1/user/") and "/leagues/" not in path:
            return httpx.Response(404, json=None)
        if body is None:
            return httpx.Response(404, json={"error": request.url.path})
        return httpx.Response(200, json=body)

    return httpx.Client(transport=httpx.MockTransport(handler))


def _seed_players(db_session) -> dict[str, Player]:
    abbr = f"C{uuid.uuid4().hex[:5].upper()}"
    team = Team(
        id=uuid.uuid4(),
        external_id=abbr,
        name=f"Team {abbr}",
        abbreviation=abbr,
        bye_week=10,
    )
    db_session.add(team)
    db_session.flush()
    # Games row makes current_season() return SEASON (2040).
    db_session.add(
        Game(
            game_id=f"{SEASON}_01_{abbr}_BUF",
            season=SEASON,
            week=1,
            season_type="REG",
            home_team=abbr,
            away_team="BUF",
            home_score=21,
            away_score=14,
        )
    )
    specs = [
        ("4046", "Patrick Mahomes", "QB"),
        ("SID-WR", "Mock Wideout", "WR"),
        ("SID-RB", "Mock Back", "RB"),
        ("SID-TE", "Mock Tight", "TE"),
        ("SID-DST", "KC", "DST"),
        ("SID-IR", "Mock Injured", "WR"),
    ]
    players = {}
    for sid, name, pos in specs:
        p = Player(
            id=uuid.uuid4(),
            team_id=team.id,
            external_id=f"ext-{sid}",
            name=name,
            position=pos,
            sleeper_id=sid if pos != "DST" else "KC",
            is_active=True,
        )
        # DST on Sleeper is the team abbreviation; keep SID-DST in the roster fixture but map
        # the DB player to KC so we assert the unmatched path for SID-DST separately...
        # Actually fixture uses SID-DST — store sleeper_id as SID-DST for the match test.
        if pos == "DST":
            p.sleeper_id = "SID-DST"
            p.name = "Kansas City D/ST"
        db_session.add(p)
        players[sid] = p
        db_session.add(
            PlayerGameLog(
                id=uuid.uuid4(),
                player_id=p.id,
                season=SEASON,
                week=1,
                stats={"fpts_ppr": 15.0, "fpts_half": 12.0, "fpts_std": 10.0},
            )
        )
        db_session.add(
            PlayerGameLog(
                id=uuid.uuid4(),
                player_id=p.id,
                season=SEASON,
                week=2,
                stats={"fpts_ppr": 21.0, "fpts_half": 18.0, "fpts_std": 16.0},
            )
        )
    db_session.commit()
    return players


def test_sleeper_lookup_and_connect_sync_is_idempotent(client, db_session, monkeypatch):
    _seed_players(db_session)
    user, headers = _auth(client, db_session)
    monkeypatch.setattr(
        "app.services.connections_service.SleeperClient",
        lambda: SleeperClient(_sleeper_http()),
    )

    lookup = client.post(
        "/connections/sleeper/lookup", json={"username": "testowner"}, headers=headers
    )
    assert lookup.status_code == 200
    body = lookup.json()
    assert body["username"] == "testowner"
    assert body["season"] == SEASON
    assert body["leagues"][0] == {
        "league_id": "999",
        "name": "Mock Dynasty",
        "size": 2,
        "scoring_preset": "ppr",
        "season": SEASON,
    }

    first = client.post(
        "/connections/sleeper",
        json={"username": "testowner", "league_id": "999"},
        headers=headers,
    )
    assert first.status_code == 200
    sync = first.json()
    assert sync["rostered"] == 6
    assert sync["unmatched_player_ids"] == ["SID-IDP"]
    conn = sync["connection"]
    assert conn["is_active_league"] is True
    assert conn["team_name"] == "Gridiron Goats"
    assert conn["scoring_preset"] == "ppr"
    assert conn["roster_size"] == 6

    second = client.post(
        "/connections/sleeper",
        json={"username": "testowner", "league_id": "999"},
        headers=headers,
    )
    assert second.status_code == 200
    assert second.json()["connection"]["id"] == conn["id"]
    assert second.json()["rostered"] == 6
    assert len(client.get("/connections", headers=headers).json()) == 1

    team = client.get("/me/team", headers=headers).json()
    assert team["connection"]["id"] == conn["id"]
    assert team["metric"] == "fpts_ppr"
    assert [p["lineup_slot"] for p in team["starters"]] == ["QB", "RB", "WR", "FLEX"]
    assert {p["name"] for p in team["starters"]} == {
        "Patrick Mahomes",
        "Mock Back",
        "Mock Wideout",
        "Mock Tight",
    }
    assert [p["name"] for p in team["bench"]] == ["Kansas City D/ST"]
    assert [p["name"] for p in team["ir"]] == ["Mock Injured"]
    assert team["starters"][0]["season_avg"] == 18.0
    assert team["starters"][0]["last3_avg"] == 18.0

    me = client.get("/auth/me", headers=headers).json()
    assert me["default_scoring"] == "ppr"


def test_activate_delete_and_resync(client, db_session, monkeypatch):
    _seed_players(db_session)
    user, headers = _auth(client, db_session)
    monkeypatch.setattr(
        "app.services.connections_service.SleeperClient",
        lambda: SleeperClient(_sleeper_http()),
    )

    a = client.post(
        "/connections/sleeper",
        json={"username": "testowner", "league_id": "999"},
        headers=headers,
    ).json()["connection"]
    b = client.post(
        "/connections/sleeper",
        json={"username": "testowner", "league_id": "888"},
        headers=headers,
    ).json()["connection"]
    assert a["is_active_league"] is True
    assert b["is_active_league"] is False
    assert b["scoring_preset"] == "half"

    activated = client.post(f"/connections/{b['id']}/activate", headers=headers).json()
    assert activated["is_active_league"] is True
    assert client.get("/auth/me", headers=headers).json()["default_scoring"] == "half"
    assert client.get("/me/team", headers=headers).json()["metric"] == "fpts_half"

    resync = client.post(f"/connections/{b['id']}/sync", headers=headers).json()
    assert resync["rostered"] == 6

    assert client.delete(f"/connections/{b['id']}", headers=headers).status_code == 204
    remaining = client.get("/connections", headers=headers).json()
    assert len(remaining) == 1
    assert remaining[0]["id"] == a["id"]
    assert remaining[0]["is_active_league"] is True


def test_connections_require_auth(client):
    assert client.get("/connections").status_code == 401
    assert client.get("/me/team").status_code == 401
    assert client.post("/connections/sleeper/lookup", json={"username": "x"}).status_code == 401


def test_targets_replace_watchlist(client, db_session):
    players = _seed_players(db_session)
    _, headers = _auth(client, db_session)
    pid = str(players["4046"].id)

    empty = client.get("/me/targets", headers=headers).json()
    assert empty["items"] == []

    created = client.post(f"/me/targets/{pid}", headers=headers)
    assert created.status_code == 201
    assert created.json()["name"] == "Patrick Mahomes"
    again = client.post(f"/me/targets/{pid}", headers=headers)
    assert again.status_code == 200

    listed = client.get("/me/targets", headers=headers).json()
    assert [p["id"] for p in listed["items"]] == [pid]

    assert client.delete(f"/me/targets/{pid}", headers=headers).status_code == 204
    assert client.get("/me/targets", headers=headers).json()["items"] == []


def test_my_team_empty_without_connection(client, db_session):
    _, headers = _auth(client, db_session)
    body = client.get("/me/team", headers=headers).json()
    assert body["connection"] is None
    assert body["metric"] == "fpts_ppr"
    assert body["starters"] == body["bench"] == body["ir"] == body["taxi"] == []
    assert body["start_sit"] == []
    assert "guide" in body["start_sit_disclaimer"].lower()
