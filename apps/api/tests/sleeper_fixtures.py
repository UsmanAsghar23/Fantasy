"""Recorded-shape Sleeper API payloads for MockTransport tests (no network)."""

USER = {
    "user_id": "111",
    "username": "testowner",
    "display_name": "Test Owner",
}

LEAGUE = {
    "league_id": "999",
    "name": "Mock Dynasty",
    "season": "2040",
    "total_rosters": 2,
    "scoring_settings": {"rec": 1.0, "pass_td": 4},
    "roster_positions": ["QB", "RB", "WR", "FLEX", "BN", "BN", "IR"],
}

LEAGUES = [LEAGUE]

ROSTERS = [
    {
        "roster_id": 1,
        "owner_id": "111",
        "co_owners": None,
        "players": ["4046", "SID-WR", "SID-RB", "SID-TE", "SID-DST", "SID-IR", "SID-IDP"],
        "starters": ["4046", "SID-RB", "SID-WR", "SID-TE"],
        "reserve": ["SID-IR"],
        "taxi": [],
    },
    {
        "roster_id": 2,
        "owner_id": "222",
        "players": ["other"],
        "starters": ["other"],
        "reserve": [],
        "taxi": [],
    },
]

LEAGUE_USERS = [
    {
        "user_id": "111",
        "username": "testowner",
        "display_name": "Test Owner",
        "metadata": {"team_name": "Gridiron Goats"},
    },
    {"user_id": "222", "username": "rival", "display_name": "Rival"},
]

HALF_PPR_LEAGUE = {
    **LEAGUE,
    "league_id": "888",
    "name": "Half PPR Mock",
    "scoring_settings": {"rec": 0.5},
}
