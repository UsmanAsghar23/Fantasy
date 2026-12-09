import httpx

from app.services.platforms import sleeper
from tests import sleeper_fixtures as fix


def _client(routes: dict) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/v1")
        if path not in routes:
            return httpx.Response(404, json=None)
        body = routes[path]
        if body is None:
            return httpx.Response(404, json=None)
        return httpx.Response(200, json=body)

    return httpx.Client(
        transport=httpx.MockTransport(handler), base_url="https://api.sleeper.app/v1"
    )


def test_scoring_preset_from_reception_points():
    assert sleeper.scoring_preset({"rec": 1}) == "ppr"
    assert sleeper.scoring_preset({"rec": 0.5}) == "half"
    assert sleeper.scoring_preset({"rec": 0}) == "std"
    assert sleeper.scoring_preset({"rec": 0.7}) == "half"
    assert sleeper.scoring_preset({}) == "std"


def test_client_parses_user_leagues_and_roster_ownership():
    client = sleeper.SleeperClient(
        _client(
            {
                "/user/testowner": fix.USER,
                "/user/111/leagues/nfl/2040": fix.LEAGUES,
                "/league/999": fix.LEAGUE,
                "/league/999/rosters": fix.ROSTERS,
                "/league/999/users": fix.LEAGUE_USERS,
            }
        )
    )
    user = client.get_user("testowner")
    assert user.user_id == "111"
    leagues = client.get_leagues("111", 2040)
    assert leagues[0].scoring_preset == "ppr"
    assert leagues[0].total_rosters == 2
    rosters = client.get_rosters("999")
    mine = next(r for r in rosters if r.is_owned_by("111"))
    assert mine.roster_id == 1
    assert "SID-IR" in mine.reserve
    assert client.get_league_users("999")["111"]["metadata"]["team_name"] == "Gridiron Goats"


def test_client_404_becomes_not_found():
    client = sleeper.SleeperClient(_client({"/user/missing": None}))
    try:
        client.get_user("missing")
    except sleeper.SleeperNotFound:
        return
    raise AssertionError("expected SleeperNotFound")
