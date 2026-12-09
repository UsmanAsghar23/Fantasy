from datetime import date

import httpx

from app.services.sync.sleeper_players import load_sleeper_players, normalize_name

PLAYERS = {"4046": {"full_name": "Patrick Mahomes", "team": "KC", "position": "QB"}}


def _client(calls: list) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json=PLAYERS)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_fetches_at_most_once_per_day(tmp_path):
    calls: list = []
    client = _client(calls)
    day = date(2026, 12, 8)

    assert load_sleeper_players(cache_dir=tmp_path, today=day, client=client) == PLAYERS
    assert load_sleeper_players(cache_dir=tmp_path, today=day, client=client) == PLAYERS
    assert len(calls) == 1

    load_sleeper_players(cache_dir=tmp_path, today=date(2026, 12, 9), client=client)
    assert len(calls) == 2
    assert [p.name for p in tmp_path.iterdir()] == ["sleeper_players_2026-12-09.json"]


def test_returns_none_when_sleeper_fails(tmp_path):
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(500)))
    assert load_sleeper_players(cache_dir=tmp_path, today=date(2026, 12, 8), client=client) is None
    assert list(tmp_path.iterdir()) == []


def test_normalize_name():
    assert normalize_name("Ben Back Jr.") == normalize_name("ben back") == "benback"
    assert normalize_name("Amon-Ra St. Brown") == "amonrastbrown"
    assert normalize_name("Marvin Harrison II") == "marvinharrison"
