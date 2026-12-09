"""Defense-vs-position matchup endpoint."""

from __future__ import annotations

from app.models.defense_vs_position import DefenseVsPosition
from app.models.game import Game
from tests.test_analytics import SEASON


def _seed_dvp(db_session):
    db_session.add(Game(game_id=f"{SEASON}_01_KC_BUF", season=SEASON, week=1,
                        season_type="REG", home_team="KC", away_team="BUF",
                        home_score=20, away_score=10))
    rows = [
        ("BUF", 8.0, 1),
        ("KC", 12.0, 2),
        ("NE", 18.0, 3),
    ]
    for team, fpts, rank in rows:
        db_session.add(
            DefenseVsPosition(
                season=SEASON,
                team=team,
                position="WR",
                games=6,
                fpts_allowed_ppr=fpts,
                fpts_allowed_half=fpts - 1,
                fpts_allowed_std=fpts - 2,
                rank_ppr=rank,
                rank_half=rank,
                rank_std=rank,
            )
        )
    db_session.commit()


def test_defense_vs_position_ranked(client, db_session):
    _seed_dvp(db_session)
    response = client.get("/matchups/defense-vs-position?position=WR&scoring=ppr")
    assert response.status_code == 200
    body = response.json()
    assert body["season"] == SEASON
    assert body["position"] == "WR"
    assert body["scoring"] == "ppr"
    assert [t["team"] for t in body["teams"]] == ["BUF", "KC", "NE"]
    assert body["teams"][0]["rank"] == 1
    assert body["teams"][0]["fpts_allowed"] == 8.0


def test_defense_vs_position_rejects_bad_position(client, db_session):
    _seed_dvp(db_session)
    assert client.get("/matchups/defense-vs-position?position=DST").status_code == 422
