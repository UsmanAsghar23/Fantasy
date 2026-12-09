"""Small nflverse-shaped DataFrames for sync tests (no network)."""

from typing import Any

import polars as pl

from app.services import scoring
from app.services.sync.nfl_sync import KICKING_COLUMNS

SEASON = 2031
PREV = SEASON - 1

TEAMS = {"AAA": "Alpha Ants", "BBB": "Bravo Bees", "CCC": "Charlie Cats", "DDD": "Delta Dogs"}


def teams() -> pl.DataFrame:
    abbrs = [*TEAMS, "OLD"]
    return pl.DataFrame(
        {
            "team_abbr": abbrs,
            "team_name": [*TEAMS.values(), "Old Relocated Team"],
            "team_logo_espn": [f"https://logos.test/{a.lower()}.png" for a in abbrs],
        }
    )


def _game(season, week, away, home, away_score, home_score) -> dict[str, Any]:
    return {
        "game_id": f"{season}_{week:02d}_{away}_{home}",
        "season": season,
        "game_type": "REG",
        "week": week,
        "gameday": f"{season}-09-{week + 9:02d}",
        "gametime": "13:00",
        "home_team": home,
        "away_team": away,
        "home_score": home_score,
        "away_score": away_score,
    }


# Week 2: BBB and DDD on bye. Week 3: AAA and CCC on bye, game not played yet.
GAMES = [
    _game(SEASON, 1, "AAA", "BBB", 17, 20),
    _game(SEASON, 1, "CCC", "DDD", 0, 10),
    _game(SEASON, 2, "CCC", "AAA", 35, 3),
    _game(SEASON, 3, "DDD", "BBB", None, None),
    _game(PREV, 1, "BBB", "AAA", 14, 21),
]


def schedules() -> pl.DataFrame:
    return pl.DataFrame(GAMES)


ROSTER_ROWS = [
    # team, week, position, status, full_name, gsis_id, sleeper_id
    ("AAA", 2, "QB", "ACT", "Alan Arrow", "T-A1", "s-a1"),
    ("AAA", 2, "WR", "ACT", "Andy Ace", "T-A2", None),
    ("AAA", 2, "K", "ACT", "Kyle Kick", "T-A3", "s-a3"),
    ("AAA", 2, "TE", "RET", "Retired Tim", "T-A4", None),
    ("AAA", 2, "LB", "ACT", "Linebacker Lou", "T-A5", None),
    ("AAA", 1, "WR", "ACT", "Cut Earlier", "T-A6", None),
    ("BBB", 1, "RB", "ACT", "Ben Back Jr.", "T-B1", None),
    ("BBB", 1, "WR", "RES", "Injured Ivan", "T-B2", "s-b2"),
    ("CCC", 2, "QB", "DEV", "Practice Pete", "T-C1", None),
    ("DDD", 1, "TE", "CUT", "Cut Carl", "T-D1", None),
]


def rosters() -> pl.DataFrame:
    rows = [
        {
            "season": SEASON,
            "team": team,
            "week": week,
            "position": position,
            "status": status,
            "full_name": name,
            "gsis_id": gsis,
            "sleeper_id": sleeper,
            "espn_id": float(i) if sleeper else None,
            "yahoo_id": None,
            "headshot_url": f"https://img.test/{gsis}.png",
        }
        for i, (team, week, position, status, name, gsis, sleeper) in enumerate(ROSTER_ROWS, 1)
    ]
    return pl.DataFrame(rows)


def _stat_row(player_id, position, season, week, team, opponent, **stats) -> dict[str, Any]:
    game = next(
        g
        for g in GAMES
        if g["season"] == season and g["week"] == week and team in (g["home_team"], g["away_team"])
    )
    row: dict[str, Any] = {
        "player_id": player_id,
        "player_display_name": player_id,
        "position": position,
        "season": season,
        "week": week,
        "season_type": "REG",
        "game_id": game["game_id"],
        "team": team,
        "opponent_team": opponent,
        "receptions": 0,
        "receiving_yards": 0,
        "passing_yards": 0,
        "fantasy_points": 0.0,
        "fantasy_points_ppr": 0.0,
        "fg_made_list": None,
        "pacr": float("nan"),
    }
    row.update(dict.fromkeys(KICKING_COLUMNS, 0))
    row.update(stats)
    return row


WEEKLY_ROWS = [
    _stat_row("T-A1", "QB", SEASON, 1, "AAA", "BBB", passing_yards=250, fantasy_points=18.0,
              fantasy_points_ppr=18.0),
    _stat_row("T-A1", "QB", SEASON, 2, "AAA", "CCC", passing_yards=180, fantasy_points=9.0,
              fantasy_points_ppr=9.0),
    _stat_row("T-A2", "WR", SEASON, 1, "AAA", "BBB", receptions=6, receiving_yards=80,
              fantasy_points=8.0, fantasy_points_ppr=14.0),
    _stat_row("T-A3", "K", SEASON, 1, "AAA", "BBB", fg_made_30_39=1, fg_made_50_59=1,
              pat_made=2),
    _stat_row("T-B1", "RB", SEASON, 1, "BBB", "AAA", fantasy_points=12.0,
              fantasy_points_ppr=15.0),
    # Not on a current roster: kept out of logs, still counted in defense vs position.
    _stat_row("T-GONE", "WR", SEASON, 2, "CCC", "AAA", fantasy_points=20.0,
              fantasy_points_ppr=26.0),
    _stat_row("T-A1", "QB", PREV, 1, "AAA", "BBB", fantasy_points=22.0, fantasy_points_ppr=22.0),
]


def weekly() -> pl.DataFrame:
    return pl.DataFrame(WEEKLY_ROWS)


def season_totals() -> pl.DataFrame:
    rows = []
    for (player_id, season), group in (
        pl.DataFrame(WEEKLY_ROWS).group_by(["player_id", "season"], maintain_order=True)
    ):
        totals = group.drop(
            ["player_display_name", "position", "week", "season_type", "game_id", "team",
             "opponent_team", "fg_made_list", "pacr"]
        ).sum()
        row = totals.to_dicts()[0]
        row.update(player_id=player_id, season=season, games=group.height, season_type="REG")
        rows.append(row)
    return pl.DataFrame(rows)


def team_stats() -> pl.DataFrame:
    rows = []
    for game in GAMES:
        if game["home_score"] is None:
            continue
        for team, opponent in (
            (game["home_team"], game["away_team"]),
            (game["away_team"], game["home_team"]),
        ):
            row = {
                "season": game["season"],
                "week": game["week"],
                "season_type": "REG",
                "game_id": game["game_id"],
                "team": team,
                "opponent_team": opponent,
            }
            row.update(dict.fromkeys(scoring.DST_EVENT_POINTS, 0))
            row["def_sacks"] = 2.0
            rows.append(row)
    return pl.DataFrame(rows)


class FakeSource:
    def teams(self) -> pl.DataFrame:
        return teams()

    def schedules(self, seasons: list[int]) -> pl.DataFrame:
        return schedules().filter(pl.col("season").is_in(seasons))

    def rosters(self, seasons: list[int]) -> pl.DataFrame:
        return rosters()

    def player_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame:
        df = weekly() if summary_level == "week" else season_totals()
        return df.filter(pl.col("season").is_in(seasons))

    def team_stats(self, seasons: list[int], summary_level: str) -> pl.DataFrame:
        return team_stats().filter(pl.col("season").is_in(seasons))


SLEEPER_PLAYERS = {
    "s-a1": {"full_name": "Alan Arrow", "team": "AAA", "position": "QB", "injury_status": None},
    "s-a2": {"full_name": "Andy Ace", "team": "AAA", "position": "WR", "gsis_id": "T-A2",
             "injury_status": "Questionable"},
    "s-b1": {"full_name": "Ben Back", "team": "BBB", "position": "RB", "injury_status": "Out"},
    "s-b2": {"full_name": "Injured Ivan", "team": "BBB", "position": "WR", "injury_status": "IR"},
}
