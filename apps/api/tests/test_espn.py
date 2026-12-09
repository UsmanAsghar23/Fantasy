"""ESPN connection tests. espn_api is mocked — no network."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.core.security import create_access_token
from app.models.fantasy_connection import FantasyConnection
from app.models.game import Game
from app.models.player import Player
from app.models.team import Team
from app.models.user import User
from app.services.platforms import espn as espn_mod
from app.services.platforms.espn import EspnAuthError
from tests.test_analytics import SEASON

PLAINTEXT_S2 = "espn_s2_secret_cookie_value"
PLAINTEXT_SWID = "{ABC-123-SWID}"


@pytest.fixture
def encryption_key(monkeypatch):
    key = Fernet.generate_key().decode()
    monkeypatch.setattr(
        "app.core.config.settings.connection_encryption_key",
        key,
    )
    monkeypatch.setattr(
        "app.core.crypto.settings.connection_encryption_key",
        key,
    )
    return key


def _auth(db_session):
    user = User(id=uuid.uuid4(), email=f"espn-{uuid.uuid4().hex[:8]}@test.dev")
    db_session.add(user)
    db_session.commit()
    token = create_access_token(user_id=user.id, email=user.email)
    return user, {"Authorization": f"Bearer {token}"}


def _seed_players(db_session) -> dict[str, Player]:
    # Avoid colliding with leftover KC DST rows from other suites in fantasy_test.
    for existing in db_session.scalars(
        select(Player)
        .options(joinedload(Player.team))
        .where(Player.position == "DST", Player.is_active.is_(True))
    ).all():
        if existing.team and existing.team.abbreviation == "KC":
            existing.is_active = False

    abbr = f"E{uuid.uuid4().hex[:5].upper()}"
    team = Team(
        id=uuid.uuid4(),
        external_id=abbr,
        name=f"Team {abbr}",
        abbreviation="KC",
        bye_week=10,
    )
    db_session.add(team)
    db_session.flush()
    db_session.add(
        Game(
            game_id=f"{SEASON}_01_{abbr}_BUF",
            season=SEASON,
            week=1,
            season_type="REG",
            home_team="KC",
            away_team="BUF",
            home_score=20,
            away_score=10,
        )
    )
    players = {}
    for espn_id, name, pos in [
        ("3139477", "Patrick Mahomes", "QB"),
        ("4241389", "Mock Wideout", "WR"),
        ("dst-kc", "Kansas City D/ST", "DST"),
    ]:
        p = Player(
            id=uuid.uuid4(),
            team_id=team.id,
            external_id=f"espn-ext-{espn_id}",
            name=name,
            position=pos,
            espn_id=None if pos == "DST" else espn_id,
            sleeper_id="KC" if pos == "DST" else None,
            is_active=True,
        )
        db_session.add(p)
        players[espn_id] = p
    db_session.commit()
    return players


class _FakePlayer:
    def __init__(self, *, name, player_id, position, pro_team, lineup_slot):
        self.name = name
        self.playerId = player_id
        self.position = position
        self.proTeam = pro_team
        self.lineupSlot = lineup_slot


class _FakeTeam:
    def __init__(self, team_id, name, roster):
        self.team_id = team_id
        self.team_name = name
        self.roster = roster


class _FakeLeague:
    def __init__(self, league_id, year, espn_s2=None, swid=None, **kwargs):
        self.league_id = int(league_id)
        self.year = int(year)
        self.espn_s2 = espn_s2
        self.swid = swid
        if espn_s2 == "bad":
            raise EspnAuthError("espn_s2 and swid are required")
        self.settings = SimpleNamespace(
            name="Mock ESPN League",
            scoring_format=[{"id": 53, "abbr": "REC", "points": 0.5}],
            position_slot_counts={"QB": 1, "WR": 2, "BE": 3, "IR": 1, "D/ST": 1},
        )
        self.teams = [
            _FakeTeam(
                1,
                "Gridiron Goats",
                [
                    _FakePlayer(
                        name="Patrick Mahomes",
                        player_id=3139477,
                        position="QB",
                        pro_team="KC",
                        lineup_slot="QB",
                    ),
                    _FakePlayer(
                        name="Mock Wideout",
                        player_id=4241389,
                        position="WR",
                        pro_team="DAL",
                        lineup_slot="WR",
                    ),
                    _FakePlayer(
                        name="Chiefs D/ST",
                        player_id=-16013,
                        position="D/ST",
                        pro_team="KC",
                        lineup_slot="D/ST",
                    ),
                    _FakePlayer(
                        name="Bench Guy",
                        player_id=999999,
                        position="RB",
                        pro_team="BUF",
                        lineup_slot="BE",
                    ),
                    _FakePlayer(
                        name="IR Guy",
                        player_id=888888,
                        position="WR",
                        pro_team="NYJ",
                        lineup_slot="IR",
                    ),
                ],
            ),
            _FakeTeam(2, "Other Team", []),
        ]


def test_scoring_preset_and_lineup_helpers():
    assert espn_mod.scoring_preset([{"id": 53, "abbr": "REC", "points": 1}]) == "ppr"
    assert espn_mod.scoring_preset([{"id": 53, "abbr": "REC", "points": 0.5}]) == "half"
    assert espn_mod.scoring_preset([{"id": 53, "abbr": "REC", "points": 0}]) == "std"
    assert espn_mod.scoring_preset([]) == "ppr"
    assert espn_mod.classify_lineup_slot("BE") == ("bench", "BE")
    assert espn_mod.classify_lineup_slot("IR") == ("ir", "IR")
    assert espn_mod.classify_lineup_slot("FLEX") == ("starter", "FLEX")


def test_espn_refuses_without_encryption_key(client, db_session, monkeypatch):
    monkeypatch.setattr("app.core.config.settings.connection_encryption_key", "")
    monkeypatch.setattr("app.core.crypto.settings.connection_encryption_key", "")
    _, headers = _auth(db_session)
    response = client.post(
        "/connections/espn/teams",
        json={"league_id": "123456"},
        headers=headers,
    )
    assert response.status_code == 503
    assert "CONNECTION_ENCRYPTION_KEY" in response.json()["detail"]


def test_espn_connect_encrypts_cookies_and_syncs(client, db_session, encryption_key, monkeypatch):
    _seed_players(db_session)
    user, headers = _auth(db_session)
    # Inject the fake League via the default factory — don't wrap module fns (that recurses).
    monkeypatch.setattr(espn_mod, "EspnLeague", _FakeLeague)
    monkeypatch.setattr(
        "app.services.connections_service.espn_platform.EspnLeague",
        _FakeLeague,
    )

    teams = client.post(
        "/connections/espn/teams",
        json={"league_id": "554433", "espn_s2": PLAINTEXT_S2, "swid": PLAINTEXT_SWID},
        headers=headers,
    )
    assert teams.status_code == 200
    body = teams.json()
    assert body["league_name"] == "Mock ESPN League"
    assert body["season"] == SEASON
    assert [t["name"] for t in body["teams"]] == ["Gridiron Goats", "Other Team"]

    connected = client.post(
        "/connections/espn",
        json={
            "league_id": "554433",
            "team_id": "1",
            "espn_s2": PLAINTEXT_S2,
            "swid": PLAINTEXT_SWID,
        },
        headers=headers,
    )
    assert connected.status_code == 200
    sync = connected.json()
    assert sync["connection"]["platform"] == "espn"
    assert sync["connection"]["scoring_preset"] == "half"
    assert sync["connection"]["needs_reauth"] is False
    assert sync["connection"]["team_name"] == "Gridiron Goats"
    assert sync["rostered"] == 3  # Mahomes, Wideout, DST; bench/IR unmatched
    assert set(sync["unmatched_player_ids"]) == {"999999", "888888"}
    # Response never includes cookies.
    dumped = str(sync)
    assert PLAINTEXT_S2 not in dumped
    assert PLAINTEXT_SWID not in dumped

    row = db_session.get(FantasyConnection, uuid.UUID(sync["connection"]["id"]))
    assert row is not None
    assert row.espn_s2_encrypted != PLAINTEXT_S2
    assert row.swid_encrypted != PLAINTEXT_SWID
    assert PLAINTEXT_S2 not in (row.espn_s2_encrypted or "")
    assert Fernet(encryption_key.encode()).decrypt(row.espn_s2_encrypted.encode()).decode() == (
        PLAINTEXT_S2
    )

    team = client.get("/me/team", headers=headers).json()
    assert team["metric"] == "fpts_half"
    assert {p["name"] for p in team["starters"]} == {
        "Patrick Mahomes",
        "Mock Wideout",
        "Kansas City D/ST",
    }
    assert client.get("/auth/me", headers=headers).json()["default_scoring"] == "half"

    # Idempotent re-sync
    again = client.post(f"/connections/{sync['connection']['id']}/sync", headers=headers)
    assert again.status_code == 200
    assert again.json()["rostered"] == 3


def test_espn_auth_failure_marks_needs_reauth(client, db_session, encryption_key, monkeypatch):
    _seed_players(db_session)
    _, headers = _auth(db_session)
    monkeypatch.setattr(espn_mod, "EspnLeague", _FakeLeague)
    monkeypatch.setattr(
        "app.services.connections_service.espn_platform.EspnLeague",
        _FakeLeague,
    )
    connected = client.post(
        "/connections/espn",
        json={
            "league_id": "554433",
            "team_id": "1",
            "espn_s2": PLAINTEXT_S2,
            "swid": PLAINTEXT_SWID,
        },
        headers=headers,
    ).json()
    connection_id = connected["connection"]["id"]

    def boom(*args, **kwargs):
        raise EspnAuthError("espn_s2 and swid are required")

    monkeypatch.setattr(
        "app.services.connections_service.espn_platform.load_team_snapshot",
        boom,
    )
    failed = client.post(f"/connections/{connection_id}/sync", headers=headers)
    assert failed.status_code == 401
    listed = client.get("/connections", headers=headers).json()
    assert listed[0]["needs_reauth"] is True
