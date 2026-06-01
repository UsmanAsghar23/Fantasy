import uuid
from datetime import date

from app.core.sports import SPORT_NFL_ID
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.models.sport import Sport
from app.models.team import Team


def _seed_player(db_session) -> Player:
    sport = db_session.get(Sport, SPORT_NFL_ID)
    if not sport:
        sport = Sport(id=SPORT_NFL_ID, code="nfl", name="NFL")
        db_session.add(sport)
        db_session.flush()

    team = Team(
        id=uuid.uuid4(),
        sport_id=SPORT_NFL_ID,
        external_id="TST",
        name="Test Team",
        abbreviation="TST",
    )
    db_session.add(team)
    db_session.flush()

    player = Player(
        id=uuid.uuid4(),
        sport_id=SPORT_NFL_ID,
        team_id=team.id,
        external_id="test-player-1",
        name="Test Player",
        position="QB",
        status="ACT",
    )
    db_session.add(player)
    db_session.flush()

    db_session.add(
        PlayerSeasonStat(
            id=uuid.uuid4(),
            player_id=player.id,
            season=2024,
            games_played=10,
            stats={"fantasy_points_ppr": 200.0, "passing_yards": 2500},
        )
    )
    for i, pts in enumerate([18.0, 22.0, 15.0, 25.0, 20.0, 17.0], start=1):
        db_session.add(
            PlayerGameLog(
                id=uuid.uuid4(),
                player_id=player.id,
                game_date=date(2024, 9, i),
                opponent_abbreviation="OPP",
                stats={"fantasy_points_ppr": pts},
            )
        )
    db_session.commit()
    db_session.refresh(player)
    return player


def test_player_analytics(client, db_session):
    player = _seed_player(db_session)
    response = client.get(f"/players/{player.id}/analytics?last_n=5&chart_games=6")
    assert response.status_code == 200
    body = response.json()
    assert body["player_id"] == str(player.id)
    assert body["sport"] == "nfl"
    assert body["metric_key"] == "fantasy_points_ppr"
    assert body["rolling_average"] is not None
    assert body["season_average_per_game"] == 20.0
    assert len(body["chart_points"]) >= 1


def test_players_search_empty(client):
    response = client.get("/players?sport=nfl&q=nonexistent-player-xyz")
    assert response.status_code == 200
    assert response.json()["total"] == 0
