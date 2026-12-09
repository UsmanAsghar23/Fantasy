import uuid

from app.core.security import create_access_token
from app.models.defense_vs_position import DefenseVsPosition
from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.user import User
from tests.test_analytics import SEASON, _player, _team


def _game(week: int, home, away, *, played: bool = True) -> Game:
    return Game(
        game_id=f"{SEASON}_{week:02d}_{away.abbreviation}_{home.abbreviation}",
        season=SEASON,
        week=week,
        season_type="REG",
        home_team=home.abbreviation,
        away_team=away.abbreviation,
        home_score=24 if played else None,
        away_score=17 if played else None,
    )


def _log(player: Player, week: int, opponent, home_away: str, **stats) -> PlayerGameLog:
    return PlayerGameLog(
        id=uuid.uuid4(),
        player_id=player.id,
        season=SEASON,
        week=week,
        opponent_abbreviation=opponent.abbreviation,
        home_away=home_away,
        stats=stats,
    )


def _seed(db_session):
    """Weeks 1-3 played, week 4 upcoming. Team A is on bye in week 2, team B in week 3."""
    a, b, c = _team(db_session), _team(db_session), _team(db_session)
    qb = _player(db_session, a, name="Compare Qb", position="QB")
    wr = _player(db_session, b, name="Compare Wr", position="WR")
    db_session.add_all(
        [
            _game(1, a, b),
            _game(2, b, c),
            _game(3, c, a),
            _game(4, a, b, played=False),
            _log(qb, 1, b, "H", fpts_ppr=20.0, passing_yards=300),
            # Week 3: team A played, the QB has no log -> dnp.
            _log(wr, 1, a, "A", fpts_ppr=11.5, receptions=5),
            _log(wr, 2, c, "H", fpts_ppr=8.25, receptions=3),
            DefenseVsPosition(season=SEASON, team=b.abbreviation, position="QB", games=3,
                              fpts_allowed_ppr=18.0, fpts_allowed_half=18.0,
                              fpts_allowed_std=18.0, rank_ppr=5, rank_half=6, rank_std=7),
        ]
    )
    db_session.commit()
    return qb, wr, a, b, c


def _compare(client, *players, **params):
    params["ids"] = ",".join(str(p.id) for p in players)
    return client.get("/players/compare", params=params)


def test_compare_statuses_and_summary(client, db_session):
    qb, wr, a, b, c = _seed(db_session)
    response = _compare(client, qb, wr)
    assert response.status_code == 200
    body = response.json()
    assert body["season"] == SEASON
    assert body["current_season"] == SEASON
    assert body["metric"] == "fpts_ppr"
    assert body["metric_label"] == "Fantasy points (PPR)"
    assert body["weeks"] == [1, 2, 3, 4]

    qb_out, wr_out = body["players"]
    assert qb_out["name"] == "Compare Qb"
    assert qb_out["team"] == a.abbreviation
    assert qb_out["points"] == [
        {"week": 1, "value": 20.0, "opponent": b.abbreviation, "home_away": "H",
         "status": "played"},
        {"week": 2, "value": None, "opponent": None, "home_away": None, "status": "bye"},
        {"week": 3, "value": None, "opponent": c.abbreviation, "home_away": "A",
         "status": "dnp"},
        {"week": 4, "value": None, "opponent": b.abbreviation, "home_away": "H",
         "status": "upcoming"},
    ]
    assert qb_out["season_avg"] == 20.0
    assert qb_out["next_opponent"] == b.abbreviation
    assert qb_out["next_opponent_rank_vs_pos"] == 5

    assert [p["status"] for p in wr_out["points"]] == ["played", "played", "bye", "upcoming"]
    assert wr_out["season_avg"] == 9.88
    assert wr_out["last3_avg"] == 9.88
    assert wr_out["next_opponent"] == a.abbreviation
    assert wr_out["next_opponent_rank_vs_pos"] is None


def test_compare_metric_and_last_n(client, db_session):
    qb, wr, *_ = _seed(db_session)
    body = _compare(client, wr, qb, metric="receptions", last_n=2).json()
    assert body["metric_label"] == "Receptions"
    # Week 4 isn't played yet, so the last 2 completed weeks are 2 and 3.
    assert body["weeks"] == [2, 3]
    assert [p["value"] for p in body["players"][0]["points"]] == [3.0, None]
    # A played QB week without the stat stays null rather than becoming 0.
    qb_points = _compare(client, qb, metric="receptions").json()["players"][0]["points"]
    assert qb_points[0] == {"week": 1, "value": None, "opponent": qb_points[0]["opponent"],
                            "home_away": "H", "status": "played"}


def test_compare_half_ppr_uses_matching_defense_rank(client, db_session):
    qb, *_ = _seed(db_session)
    body = _compare(client, qb, metric="fpts_half").json()
    assert body["players"][0]["next_opponent_rank_vs_pos"] == 6


def test_compare_validation(client, db_session):
    qb, wr, *_ = _seed(db_session)
    five = ",".join(str(uuid.uuid4()) for _ in range(5))
    assert client.get(f"/players/compare?ids={five}").status_code == 400
    assert client.get("/players/compare").status_code == 400
    assert client.get("/players/compare?ids=not-a-uuid").status_code == 400
    assert _compare(client, qb, metric="DROP TABLE").status_code == 422

    unknown = uuid.uuid4()
    response = client.get(f"/players/compare?ids={qb.id},{unknown}")
    assert response.status_code == 404
    assert str(unknown) in response.json()["detail"]

    dupes = client.get(f"/players/compare?ids={qb.id},{qb.id},{wr.id}").json()
    assert [p["name"] for p in dupes["players"]] == ["Compare Qb", "Compare Wr"]


def test_compare_four_mixed_positions(client, db_session):
    qb, wr, a, b, _ = _seed(db_session)
    k = _player(db_session, a, name="Compare K", position="K")
    dst = _player(db_session, b, name="Compare DST", position="DST")
    db_session.commit()
    body = _compare(client, qb, wr, k, dst).json()
    assert [p["position"] for p in body["players"]] == ["QB", "WR", "K", "DST"]
    assert [p["status"] for p in body["players"][2]["points"]] == [
        "dnp", "bye", "dnp", "upcoming"
    ]


def test_auth_me_default_scoring_is_ppr_without_a_connection(client, db_session):
    user = User(id=uuid.uuid4(), email=f"compare-{uuid.uuid4().hex[:8]}@test.dev")
    db_session.add(user)
    db_session.commit()
    token = create_access_token(user_id=user.id, email=user.email)
    body = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert body["default_scoring"] == "ppr"
