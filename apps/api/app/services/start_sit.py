"""Start/sit guide: transparent score + FLEX/SUPER_FLEX eligibility."""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

OUT_INJURY_STATUSES = {"out", "ir", "o", "injured reserve"}

FLEX_POSITIONS = frozenset({"RB", "WR", "TE"})
SUPER_FLEX_POSITIONS = frozenset({"QB", "RB", "WR", "TE"})
WRRB_POSITIONS = frozenset({"RB", "WR"})
REC_FLEX_POSITIONS = frozenset({"WR", "TE"})

# Slot labels (upper) that accept a set of positions instead of an exact match.
SLOT_ELIGIBILITY: dict[str, frozenset[str]] = {
    "FLEX": FLEX_POSITIONS,
    "W/R/T": FLEX_POSITIONS,
    "WR/RB/TE": FLEX_POSITIONS,
    "RB/WR/TE": FLEX_POSITIONS,
    "SUPER_FLEX": SUPER_FLEX_POSITIONS,
    "SUPERFLEX": SUPER_FLEX_POSITIONS,
    "Q/W/R/T": SUPER_FLEX_POSITIONS,
    "OP": SUPER_FLEX_POSITIONS,
    "WRRB": WRRB_POSITIONS,
    "RB/WR": WRRB_POSITIONS,
    "WR/RB": WRRB_POSITIONS,
    "W/R": WRRB_POSITIONS,
    "REC_FLEX": REC_FLEX_POSITIONS,
    "WR/TE": REC_FLEX_POSITIONS,
}

DST_ALIASES = frozenset({"DST", "D/ST", "DEF", "D"})


def normalize_position(position: str | None) -> str | None:
    if not position:
        return None
    pos = position.strip().upper()
    if pos in DST_ALIASES:
        return "DST"
    return pos


def normalize_slot(slot: str | None) -> str | None:
    if not slot:
        return None
    label = slot.strip().upper()
    if label in DST_ALIASES:
        return "DST"
    return label


def eligible_for_slot(position: str | None, slot: str | None) -> bool:
    """Whether a player at `position` can fill lineup `slot` (e.g. FLEX, QB)."""
    pos = normalize_position(position)
    slot_label = normalize_slot(slot)
    if not pos or not slot_label:
        return False
    allowed = SLOT_ELIGIBILITY.get(slot_label)
    if allowed is not None:
        return pos in allowed
    return pos == slot_label


def is_inactive_injury(status: str | None) -> bool:
    if not status:
        return False
    cleaned = status.strip().lower()
    if cleaned in OUT_INJURY_STATUSES:
        return True
    return cleaned.startswith("ir")


def is_on_bye(bye_week: int | None, current_week: int | None) -> bool:
    return bye_week is not None and current_week is not None and bye_week == current_week


def matchup_adjusted_avg(
    season_avg: float | None,
    opp_fpts_allowed: float | None,
    league_avg_allowed: float | None,
) -> float:
    season = float(season_avg or 0.0)
    if (
        opp_fpts_allowed is not None
        and league_avg_allowed is not None
        and league_avg_allowed > 0
    ):
        return season * (float(opp_fpts_allowed) / float(league_avg_allowed))
    return season


def start_sit_score(
    *,
    last3_avg: float | None,
    season_avg: float | None,
    matchup_adjusted: float,
    on_bye: bool,
    injury_status: str | None,
) -> float:
    """0.5×last3 + 0.3×season + 0.2×matchup_adjusted; 0 if bye or Out/IR."""
    if on_bye or is_inactive_injury(injury_status):
        return 0.0
    return round(
        0.5 * float(last3_avg or 0.0)
        + 0.3 * float(season_avg or 0.0)
        + 0.2 * float(matchup_adjusted),
        2,
    )


@dataclass(frozen=True)
class ScoreBreakdown:
    score: float
    last3_avg: float
    season_avg: float
    matchup_adjusted_avg: float
    on_bye: bool
    inactive: bool


def score_breakdown(
    *,
    last3_avg: float | None,
    season_avg: float | None,
    opp_fpts_allowed: float | None,
    league_avg_allowed: float | None,
    bye_week: int | None,
    current_week: int | None,
    injury_status: str | None,
) -> ScoreBreakdown:
    on_bye = is_on_bye(bye_week, current_week)
    inactive = is_inactive_injury(injury_status)
    adjusted = matchup_adjusted_avg(season_avg, opp_fpts_allowed, league_avg_allowed)
    score = start_sit_score(
        last3_avg=last3_avg,
        season_avg=season_avg,
        matchup_adjusted=adjusted,
        on_bye=on_bye,
        injury_status=injury_status,
    )
    return ScoreBreakdown(
        score=score,
        last3_avg=round(float(last3_avg or 0.0), 2),
        season_avg=round(float(season_avg or 0.0), 2),
        matchup_adjusted_avg=round(adjusted, 2),
        on_bye=on_bye,
        inactive=inactive,
    )


@dataclass(frozen=True)
class StartSitCandidate:
    player_id: UUID
    name: str
    position: str | None
    slot: str
    lineup_slot: str | None
    season_avg: float | None
    last3_avg: float | None
    bye_week: int | None
    injury_status: str | None
    opp_fpts_allowed: float | None


@dataclass(frozen=True)
class StartSitSuggestion:
    bench_player_id: UUID
    bench_name: str
    starter_player_id: UUID
    starter_name: str
    lineup_slot: str
    bench_score: float
    starter_score: float
    margin_pct: float
    bench: ScoreBreakdown
    starter: ScoreBreakdown
    message: str


SUGGESTION_MARGIN = 0.10  # bench must beat starter by ≥ 10%


def build_suggestions(
    starters: list[StartSitCandidate],
    bench: list[StartSitCandidate],
    *,
    league_avg_by_position: dict[str, float | None],
    current_week: int | None,
) -> list[StartSitSuggestion]:
    """Flag bench players who outscore an eligible starter slot by ≥ 10%."""
    out: list[StartSitSuggestion] = []
    for starter in starters:
        slot = starter.lineup_slot or normalize_position(starter.position)
        if not slot:
            continue
        starter_pos = normalize_position(starter.position) or ""
        starter_avg = league_avg_by_position.get(starter_pos)
        starter_bd = score_breakdown(
            last3_avg=starter.last3_avg,
            season_avg=starter.season_avg,
            opp_fpts_allowed=starter.opp_fpts_allowed,
            league_avg_allowed=starter_avg,
            bye_week=starter.bye_week,
            current_week=current_week,
            injury_status=starter.injury_status,
        )
        for candidate in bench:
            if not eligible_for_slot(candidate.position, slot):
                continue
            cand_pos = normalize_position(candidate.position) or ""
            cand_avg = league_avg_by_position.get(cand_pos)
            bench_bd = score_breakdown(
                last3_avg=candidate.last3_avg,
                season_avg=candidate.season_avg,
                opp_fpts_allowed=candidate.opp_fpts_allowed,
                league_avg_allowed=cand_avg,
                bye_week=candidate.bye_week,
                current_week=current_week,
                injury_status=candidate.injury_status,
            )
            if bench_bd.score <= 0:
                continue
            if starter_bd.score <= 0:
                # Starter is bye/Out — any positive eligible bench is a suggestion.
                margin = 1.0
            else:
                margin = (bench_bd.score - starter_bd.score) / starter_bd.score
            if margin < SUGGESTION_MARGIN:
                continue
            out.append(
                StartSitSuggestion(
                    bench_player_id=candidate.player_id,
                    bench_name=candidate.name,
                    starter_player_id=starter.player_id,
                    starter_name=starter.name,
                    lineup_slot=slot,
                    bench_score=bench_bd.score,
                    starter_score=starter_bd.score,
                    margin_pct=round(margin * 100, 1),
                    bench=bench_bd,
                    starter=starter_bd,
                    message=(
                        f"Consider starting {candidate.name} over {starter.name} "
                        f"({slot})"
                    ),
                )
            )
    out.sort(key=lambda s: (-s.margin_pct, s.bench_name, s.starter_name))
    return out
