import pytest

from app.services import scoring


def test_skill_points_derive_half_ppr():
    points = scoring.fantasy_points("WR", {"fantasy_points": 10.0, "fantasy_points_ppr": 15.0})
    assert points == {"fpts_std": 10.0, "fpts_half": 12.5, "fpts_ppr": 15.0}


def test_skill_points_treat_missing_as_zero():
    assert scoring.fantasy_points("RB", {}) == {"fpts_std": 0.0, "fpts_half": 0.0, "fpts_ppr": 0.0}


def test_kicker_points():
    stats = {
        "fg_made_20_29": 1,
        "fg_made_30_39": 1,  # 2 x 3
        "fg_made_40_49": 1,  # 4
        "fg_made_50_59": 1,  # 5
        "pat_made": 3,  # 3
        "fg_missed": 1,  # -1
        "pat_blocked": 1,  # -1
    }
    assert scoring.fantasy_points("K", stats) == {
        "fpts_std": 16.0,
        "fpts_half": 16.0,
        "fpts_ppr": 16.0,
    }


def test_kicker_60_plus_counts_as_50_plus():
    assert scoring.kicker_points({"fg_made_60_": 1})["fpts_ppr"] == 5.0


def test_dst_points():
    stats = {
        "def_sacks": 3,
        "def_interceptions": 1,
        "fumble_recovery_opp": 1,
        "def_safeties": 1,
        "def_tds": 1,
        "special_teams_tds": 1,
    }
    # 3 + 2 + 2 + 2 + 6 + 6 = 21, shutout +10
    assert scoring.fantasy_points("DST", stats, points_allowed=0)["fpts_std"] == 31.0
    assert scoring.fantasy_points("DST", stats, points_allowed=None)["fpts_ppr"] == 21.0


@pytest.mark.parametrize(
    ("allowed", "expected"),
    [
        (0, 10),
        (1, 7),
        (6, 7),
        (7, 4),
        (13, 4),
        (14, 1),
        (20, 1),
        (21, 0),
        (27, 0),
        (28, -1),
        (34, -1),
        (35, -4),
        (52, -4),
    ],
)
def test_dst_points_allowed_tiers(allowed, expected):
    assert scoring.points_allowed_score(allowed) == expected
