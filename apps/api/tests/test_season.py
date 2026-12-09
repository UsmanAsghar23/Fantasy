from datetime import date

import httpx
import pytest

from app.services import season
from app.services.season import NflState


@pytest.fixture(autouse=True)
def _clear_state_cache():
    season.clear_cache()
    yield
    season.clear_cache()


def _client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_get_nfl_state_parses_sleeper():
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == season.SLEEPER_STATE_URL
        return httpx.Response(200, json={"season": "2026", "week": 14, "season_type": "regular"})

    assert season.get_nfl_state(_client(handler)) == NflState(2026, 14, "REG")


def test_get_nfl_state_maps_postseason():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"season": "2026", "week": 2, "season_type": "post"})

    assert season.get_nfl_state(_client(handler)).season_type == "POST"


def test_get_nfl_state_falls_back_when_sleeper_fails():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    state = season.get_nfl_state(_client(handler))
    assert state == season.fallback_state()
    assert state.week is None


def test_get_nfl_state_is_cached():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"season": "2026", "week": 14, "season_type": "regular"})

    client = _client(handler)
    season.get_nfl_state(client)
    season.get_nfl_state(client)
    assert len(calls) == 1


@pytest.mark.parametrize(
    ("today", "expected"),
    [(date(2026, 8, 31), 2025), (date(2026, 9, 1), 2026), (date(2027, 1, 15), 2026)],
)
def test_fallback_state(today, expected):
    assert season.fallback_state(today).season == expected


def test_seasons_to_sync():
    assert season.seasons_to_sync(NflState(2026, 14, "REG")) == [2026, 2025]
