"""Fantasy scoring presets (standard / half PPR / PPR) for skill players, kickers and DST."""

from collections.abc import Mapping
from typing import Any

PRESETS = ("std", "half", "ppr")
FPTS_KEYS = {preset: f"fpts_{preset}" for preset in PRESETS}

KICKER_FG_POINTS = {
    ("fg_made_0_19", "fg_made_20_29", "fg_made_30_39"): 3,
    ("fg_made_40_49",): 4,
    ("fg_made_50_59", "fg_made_60_"): 5,
}
KICKER_XP_POINTS = 1
KICKER_MISS_POINTS = -1
KICKER_MISS_KEYS = ("fg_missed", "fg_blocked", "pat_missed", "pat_blocked")

DST_EVENT_POINTS = {
    "def_sacks": 1,
    "def_interceptions": 2,
    "fumble_recovery_opp": 2,
    "def_safeties": 2,
    "def_tds": 6,
    "special_teams_tds": 6,
}
# (max points allowed, fantasy points), checked in order.
DST_POINTS_ALLOWED_TIERS = (
    (0, 10),
    (6, 7),
    (13, 4),
    (20, 1),
    (27, 0),
    (34, -1),
)
DST_POINTS_ALLOWED_WORST = -4


def _num(stats: Mapping[str, Any], key: str) -> float:
    value = stats.get(key)
    if value is None:
        return 0.0
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _same_for_all(points: float) -> dict[str, float]:
    value = round(points, 2)
    return {FPTS_KEYS[preset]: value for preset in PRESETS}


def skill_points(stats: Mapping[str, Any]) -> dict[str, float]:
    std = _num(stats, "fantasy_points")
    ppr = _num(stats, "fantasy_points_ppr")
    return {
        FPTS_KEYS["std"]: round(std, 2),
        FPTS_KEYS["half"]: round((std + ppr) / 2, 2),
        FPTS_KEYS["ppr"]: round(ppr, 2),
    }


def kicker_points(stats: Mapping[str, Any]) -> dict[str, float]:
    points = sum(
        value * sum(_num(stats, key) for key in keys) for keys, value in KICKER_FG_POINTS.items()
    )
    points += KICKER_XP_POINTS * _num(stats, "pat_made")
    points += KICKER_MISS_POINTS * sum(_num(stats, key) for key in KICKER_MISS_KEYS)
    return _same_for_all(points)


def points_allowed_score(points_allowed: float) -> int:
    for ceiling, score in DST_POINTS_ALLOWED_TIERS:
        if points_allowed <= ceiling:
            return score
    return DST_POINTS_ALLOWED_WORST


def dst_points(stats: Mapping[str, Any], points_allowed: float | None) -> dict[str, float]:
    points = sum(value * _num(stats, key) for key, value in DST_EVENT_POINTS.items())
    if points_allowed is not None:
        points += points_allowed_score(points_allowed)
    return _same_for_all(points)


def fantasy_points(
    position: str | None,
    stats: Mapping[str, Any],
    *,
    points_allowed: float | None = None,
) -> dict[str, float]:
    if position == "K":
        return kicker_points(stats)
    if position == "DST":
        return dst_points(stats, points_allowed)
    return skill_points(stats)
