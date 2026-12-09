"""Unit tests for start/sit score formula and FLEX eligibility."""

from uuid import uuid4

from app.services.start_sit import (
    StartSitCandidate,
    build_suggestions,
    eligible_for_slot,
    matchup_adjusted_avg,
    start_sit_score,
)


def test_eligible_for_exact_and_flex_slots():
    assert eligible_for_slot("RB", "RB")
    assert not eligible_for_slot("WR", "RB")
    assert eligible_for_slot("WR", "FLEX")
    assert eligible_for_slot("TE", "FLEX")
    assert eligible_for_slot("RB", "FLEX")
    assert not eligible_for_slot("QB", "FLEX")
    assert eligible_for_slot("QB", "SUPER_FLEX")
    assert eligible_for_slot("WR", "SUPER_FLEX")
    assert eligible_for_slot("DST", "D/ST")
    assert eligible_for_slot("D/ST", "DST")
    assert not eligible_for_slot(None, "FLEX")


def test_matchup_adjusted_scales_by_defense():
    # Soft defense (18) vs league avg 12 → 1.5× season avg
    assert matchup_adjusted_avg(10.0, 18.0, 12.0) == 15.0
    assert matchup_adjusted_avg(10.0, None, 12.0) == 10.0
    assert matchup_adjusted_avg(None, 18.0, 12.0) == 0.0


def test_score_formula_weights():
    # 0.5*12 + 0.3*10 + 0.2*15 = 6 + 3 + 3 = 12
    assert (
        start_sit_score(
            last3_avg=12.0,
            season_avg=10.0,
            matchup_adjusted=15.0,
            on_bye=False,
            injury_status=None,
        )
        == 12.0
    )


def test_score_zero_on_bye_or_out():
    assert (
        start_sit_score(
            last3_avg=20.0,
            season_avg=20.0,
            matchup_adjusted=20.0,
            on_bye=True,
            injury_status=None,
        )
        == 0.0
    )
    assert (
        start_sit_score(
            last3_avg=20.0,
            season_avg=20.0,
            matchup_adjusted=20.0,
            on_bye=False,
            injury_status="Out",
        )
        == 0.0
    )
    assert (
        start_sit_score(
            last3_avg=20.0,
            season_avg=20.0,
            matchup_adjusted=20.0,
            on_bye=False,
            injury_status="IR",
        )
        == 0.0
    )


def _cand(**kwargs) -> StartSitCandidate:
    defaults = dict(
        player_id=uuid4(),
        name="Player",
        position="WR",
        slot="starter",
        lineup_slot="FLEX",
        season_avg=10.0,
        last3_avg=10.0,
        bye_week=None,
        injury_status=None,
        opp_fpts_allowed=12.0,
    )
    defaults.update(kwargs)
    return StartSitCandidate(**defaults)


def test_suggestion_requires_ten_percent_and_eligibility():
    starter = _cand(
        name="Starter WR",
        position="WR",
        lineup_slot="FLEX",
        season_avg=10.0,
        last3_avg=10.0,
        opp_fpts_allowed=12.0,
    )
    # Same matchup context → scores equal → no suggestion
    equal_bench = _cand(
        name="Equal Bench",
        position="RB",
        slot="bench",
        lineup_slot=None,
        season_avg=10.0,
        last3_avg=10.0,
        opp_fpts_allowed=12.0,
    )
    # ~20% better
    better = _cand(
        name="Hot Bench",
        position="RB",
        slot="bench",
        lineup_slot=None,
        season_avg=12.0,
        last3_avg=12.0,
        opp_fpts_allowed=12.0,
    )
    # Better but ineligible (QB can't fill FLEX)
    qb = _cand(
        name="Backup QB",
        position="QB",
        slot="bench",
        lineup_slot=None,
        season_avg=30.0,
        last3_avg=30.0,
        opp_fpts_allowed=12.0,
    )
    # Out — score 0, never suggested
    injured = _cand(
        name="Hurt RB",
        position="RB",
        slot="bench",
        lineup_slot=None,
        season_avg=40.0,
        last3_avg=40.0,
        injury_status="Out",
        opp_fpts_allowed=12.0,
    )

    suggestions = build_suggestions(
        [starter],
        [equal_bench, better, qb, injured],
        league_avg_by_position={"WR": 12.0, "RB": 12.0, "QB": 12.0},
        current_week=7,
    )
    assert len(suggestions) == 1
    assert suggestions[0].bench_name == "Hot Bench"
    assert suggestions[0].starter_name == "Starter WR"
    assert suggestions[0].margin_pct >= 10.0


def test_bye_starter_allows_eligible_bench():
    starter = _cand(
        name="Bye Guy",
        position="RB",
        lineup_slot="RB",
        bye_week=8,
        season_avg=15.0,
        last3_avg=15.0,
    )
    bench = _cand(
        name="Fill-in",
        position="RB",
        slot="bench",
        lineup_slot=None,
        season_avg=8.0,
        last3_avg=8.0,
    )
    suggestions = build_suggestions(
        [starter],
        [bench],
        league_avg_by_position={"RB": 12.0},
        current_week=8,
    )
    assert len(suggestions) == 1
    assert suggestions[0].starter_score == 0.0
    assert suggestions[0].bench_score > 0
