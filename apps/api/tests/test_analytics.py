import uuid

from app.models.defense_vs_position import DefenseVsPosition
from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.models.team import Team

# Later than any real season, so it is the "current season" inside each test transaction.
SEASON = 2040


def _team(db_session) -> Team:
    abbr = f"T{uuid.uuid4().hex[:5].upper()}"
    team = Team(id=uuid.uuid4(), external_id=abbr, name=f"Team {abbr}", abbreviation=abbr,
                bye_week=9)
    db_session.add(team)
    db_session.flush()
    return team


def _player(db_session, team: Team, *, name: str, position: str = "QB", active: bool = True,
            fpts: float | None = None) -> Player:
    player = Player(
        id=uuid.uuid4(),
        team_id=team.id,
        external_id=f"test-player-{uuid.uuid4().hex[:8]}",
        name=name,
        position=position,
        status="ACT",
        is_active=active,
        injury_status="Questionable",
        headshot_url="https://img.test/p.png",
    )
    db_session.add(player)
    db_session.flush()
    if fpts is not None:
        db_session.add(
            PlayerSeasonStat(
                id=uuid.uuid4(),
                player_id=player.id,
                season=SEASON,
                games_played=10,
                stats={"fpts_ppr": fpts},
                fpts_ppr=fpts,
            )
        )
    return player


def _seed_analytics(db_session) -> tuple[Player, Team]:
    team = _team(db_session)
    opponent = _team(db_session)
    player = _player(db_session, team, name="Analytics Player")
    db_session.add(
        PlayerSeasonStat(
            id=uuid.uuid4(),
            player_id=player.id,
            season=SEASON,
            games_played=10,
            stats={"fpts_ppr": 200.0, "passing_yards": 2500},
            fpts_ppr=200.0,
        )
    )
    db_session.add(
        PlayerSeasonStat(
            id=uuid.uuid4(),
            player_id=player.id,
            season=SEASON - 2,
            games_played=17,
            stats={"fpts_ppr": 1.0},
            fpts_ppr=1.0,
        )
    )
    for week, pts in enumerate([18.0, 22.0, 15.0, 25.0, 20.0, 17.0], start=1):
        db_session.add(
            PlayerGameLog(
                id=uuid.uuid4(),
                player_id=player.id,
                season=SEASON,
                week=week,
                opponent_abbreviation=opponent.abbreviation,
                home_away="H" if week % 2 else "A",
                stats={"fpts_ppr": pts, "passing_yards": 200 + week},
            )
        )
    db_session.add_all(
        [
            Game(game_id=f"{SEASON}_06_{team.abbreviation}", season=SEASON, week=6,
                 season_type="REG", home_team=team.abbreviation,
                 away_team=opponent.abbreviation, home_score=21, away_score=14),
            Game(game_id=f"{SEASON}_07_{team.abbreviation}", season=SEASON, week=7,
                 season_type="REG", home_team=opponent.abbreviation,
                 away_team=team.abbreviation),
            DefenseVsPosition(season=SEASON, team=opponent.abbreviation, position="QB", games=6,
                              fpts_allowed_ppr=14.2, fpts_allowed_half=14.2,
                              fpts_allowed_std=14.2, rank_ppr=3, rank_half=3, rank_std=3),
        ]
    )
    db_session.commit()
    return player, opponent


def test_player_analytics(client, db_session):
    player, opponent = _seed_analytics(db_session)
    response = client.get(f"/players/{player.id}/analytics?last_n=5&chart_games=6")
    assert response.status_code == 200
    body = response.json()
    assert body["player_id"] == str(player.id)
    assert body["metric_key"] == "fpts_ppr"
    assert body["metric_label"] == "Fantasy points (PPR)"
    assert body["rolling_average"] == 19.8  # weeks 6..2
    assert body["season_average_per_game"] == 20.0
    assert [p["week"] for p in body["chart_points"]] == [1, 2, 3, 4, 5, 6]
    assert body["chart_points"][0] == {
        "season": SEASON,
        "week": 1,
        "opponent": opponent.abbreviation,
        "value": 18.0,
    }
    assert body["next_opponent"] == {
        "abbreviation": opponent.abbreviation,
        "week": 7,
        "home_away": "A",
        "kickoff": None,
        "defense_rank": 3,
        "defense_fpts_allowed": 14.2,
        "rank_total": 1,
    }


def test_player_analytics_custom_metric(client, db_session):
    player, _ = _seed_analytics(db_session)
    body = client.get(f"/players/{player.id}/analytics?metric=passing_yards&chart_games=2").json()
    assert body["metric_key"] == "passing_yards"
    assert [p["value"] for p in body["chart_points"]] == [205.0, 206.0]
    assert body["season_average_per_game"] == 250.0


def test_player_analytics_rejects_bad_metric(client, db_session):
    player, _ = _seed_analytics(db_session)
    response = client.get(f"/players/{player.id}/analytics?metric=DROP%20TABLE")
    assert response.status_code == 422


def test_player_detail_is_week_based_and_recent_seasons_only(client, db_session):
    player, opponent = _seed_analytics(db_session)
    body = client.get(f"/players/{player.id}?game_log_limit=2").json()
    assert body["bye_week"] == 9
    assert body["injury_status"] == "Questionable"
    assert [s["season"] for s in body["season_stats"]] == [SEASON]
    assert body["recent_game_logs"][0] == {
        "season": SEASON,
        "week": 6,
        "season_type": "REG",
        "opponent_abbreviation": opponent.abbreviation,
        "home_away": "A",
        "stats": {"fpts_ppr": 17.0, "passing_yards": 206},
    }
    assert len(body["recent_game_logs"]) == 2


def test_players_list_active_only_by_default(client, db_session):
    team = _team(db_session)
    _player(db_session, team, name="Zz Listtest Active")
    _player(db_session, team, name="Zz Listtest Retired", active=False)
    db_session.commit()

    active = client.get("/players?q=Zz Listtest").json()
    assert [p["name"] for p in active["items"]] == ["Zz Listtest Active"]
    assert active["items"][0]["bye_week"] == 9
    assert active["items"][0]["headshot_url"] == "https://img.test/p.png"

    everyone = client.get("/players?q=Zz Listtest&include_inactive=true").json()
    assert everyone["total"] == 2


def test_players_list_orders_by_current_season_ppr_and_filters_position(client, db_session):
    team = _team(db_session)
    db_session.add(Game(game_id=f"{SEASON}_01_{team.abbreviation}", season=SEASON, week=1,
                        season_type="REG", home_team=team.abbreviation, away_team="ZZZ"))
    _player(db_session, team, name="Order Middle", position="TE", fpts=150.0)
    _player(db_session, team, name="Order Top", position="TE", fpts=900.0)
    _player(db_session, team, name="Order Wr", position="WR", fpts=950.0)
    db_session.commit()

    body = client.get("/players?position=TE&page_size=2").json()
    assert [p["name"] for p in body["items"]] == ["Order Top", "Order Middle"]
    assert all(p["position"] == "TE" for p in body["items"])


def test_players_list_rejects_unknown_position(client):
    assert client.get("/players?position=LB").status_code == 422


def test_players_search_empty(client):
    response = client.get("/players?q=nonexistent-player-xyz")
    assert response.status_code == 200
    assert response.json()["total"] == 0
