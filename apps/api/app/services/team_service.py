"""Active-league roster view for My Team."""

from __future__ import annotations

from statistics import mean
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.roster_entry import RosterEntry
from app.models.user import User
from app.schemas.team import MyTeam, StartSitSuggestionOut, TeamPlayer
from app.services.analytics_service import PRESET_BY_METRIC, find_next_opponent, to_float
from app.services.connections_service import active_connection, connection_out
from app.services.matchups_service import position_league_avg_allowed
from app.services.season import current_season
from app.services.start_sit import (
    StartSitCandidate,
    build_suggestions,
    normalize_position,
    score_breakdown,
)

METRIC_BY_PRESET = {"ppr": "fpts_ppr", "half": "fpts_half", "std": "fpts_std"}
SLOT_ORDER = ("starter", "bench", "ir", "taxi")


def _avg(values: list[float]) -> float | None:
    return round(mean(values), 2) if values else None


def _player_avgs(
    logs_by_player: dict[UUID, list[PlayerGameLog]],
    player_id: UUID,
    metric: str,
) -> tuple[float | None, float | None]:
    values = [
        v
        for log in logs_by_player.get(player_id, [])
        if (v := to_float(log.stats.get(metric))) is not None
    ]
    return _avg(values), _avg(values[-3:])


def _infer_current_week(db: Session, season: int) -> int | None:
    return db.scalar(
        select(func.min(Game.week)).where(
            Game.season == season,
            Game.season_type == "REG",
            Game.home_score.is_(None),
        )
    )


def get_my_team(db: Session, user: User) -> MyTeam:
    connection = active_connection(db, user.id)
    if not connection:
        return MyTeam(
            connection=None, metric="fpts_ppr", starters=[], bench=[], ir=[], taxi=[]
        )

    metric = METRIC_BY_PRESET.get(connection.scoring_preset, "fpts_ppr")
    preset = PRESET_BY_METRIC.get(metric, connection.scoring_preset)
    season = current_season(db)
    current_week = _infer_current_week(db, season)

    entries = db.scalars(
        select(RosterEntry)
        .where(RosterEntry.connection_id == connection.id)
        .options(joinedload(RosterEntry.player).joinedload(Player.team))
    ).all()
    player_ids = [e.player_id for e in entries]
    logs_by_player: dict[UUID, list[PlayerGameLog]] = {pid: [] for pid in player_ids}
    if player_ids:
        logs = db.scalars(
            select(PlayerGameLog)
            .where(
                PlayerGameLog.player_id.in_(player_ids),
                PlayerGameLog.season == season,
                PlayerGameLog.season_type == "REG",
            )
            .order_by(PlayerGameLog.week)
        ).all()
        for log in logs:
            logs_by_player.setdefault(log.player_id, []).append(log)

    league_avg_by_position: dict[str, float | None] = {}
    for pos in ("QB", "RB", "WR", "TE", "K"):
        league_avg_by_position[pos] = position_league_avg_allowed(
            db, season=season, position=pos, scoring=preset  # type: ignore[arg-type]
        )

    grouped: dict[str, list[TeamPlayer]] = {slot: [] for slot in SLOT_ORDER}
    candidates: dict[str, list[StartSitCandidate]] = {"starter": [], "bench": []}
    for entry in entries:
        player = entry.player
        season_avg, last3_avg = _player_avgs(logs_by_player, player.id, metric)
        next_opp = find_next_opponent(db, player=player, season=season, preset=preset)
        opp_fpts = next_opp.defense_fpts_allowed if next_opp else None
        pos = normalize_position(player.position) or ""
        breakdown = score_breakdown(
            last3_avg=last3_avg,
            season_avg=season_avg,
            opp_fpts_allowed=opp_fpts,
            league_avg_allowed=league_avg_by_position.get(pos),
            bye_week=player.team.bye_week if player.team else None,
            current_week=current_week,
            injury_status=player.injury_status,
        )
        team_player = TeamPlayer(
            player_id=player.id,
            name=player.name,
            position=player.position,
            team=player.team.abbreviation if player.team else None,
            headshot_url=player.headshot_url,
            injury_status=player.injury_status,
            bye_week=player.team.bye_week if player.team else None,
            slot=entry.slot,
            lineup_slot=entry.lineup_slot,
            season_avg=season_avg,
            last3_avg=last3_avg,
            next_opponent=next_opp.abbreviation if next_opp else None,
            next_opponent_home_away=next_opp.home_away if next_opp else None,
            next_opponent_week=next_opp.week if next_opp else None,
            next_opponent_rank_vs_pos=next_opp.defense_rank if next_opp else None,
            next_opponent_fpts_allowed=opp_fpts,
            start_sit_score=breakdown.score,
            start_sit_last3=breakdown.last3_avg,
            start_sit_season=breakdown.season_avg,
            start_sit_matchup_adj=breakdown.matchup_adjusted_avg,
        )
        grouped.setdefault(entry.slot, []).append(team_player)
        if entry.slot in candidates:
            candidates[entry.slot].append(
                StartSitCandidate(
                    player_id=player.id,
                    name=player.name,
                    position=player.position,
                    slot=entry.slot,
                    lineup_slot=entry.lineup_slot,
                    season_avg=season_avg,
                    last3_avg=last3_avg,
                    bye_week=player.team.bye_week if player.team else None,
                    injury_status=player.injury_status,
                    opp_fpts_allowed=opp_fpts,
                )
            )

    def _sort_key(p: TeamPlayer) -> tuple:
        if p.slot == "starter" and p.lineup_slot:
            order = list(connection.roster_positions or [])
            try:
                return (0, order.index(p.lineup_slot), p.name)
            except ValueError:
                return (1, 0, p.name)
        return (2, 0, p.name)

    for slot in grouped:
        grouped[slot].sort(key=_sort_key)

    suggestions = build_suggestions(
        candidates["starter"],
        candidates["bench"],
        league_avg_by_position=league_avg_by_position,
        current_week=current_week,
    )

    db.refresh(connection)
    return MyTeam(
        connection=connection_out(connection),
        metric=metric,
        starters=grouped.get("starter", []),
        bench=grouped.get("bench", []),
        ir=grouped.get("ir", []),
        taxi=grouped.get("taxi", []),
        start_sit=[
            StartSitSuggestionOut(
                bench_player_id=s.bench_player_id,
                bench_name=s.bench_name,
                starter_player_id=s.starter_player_id,
                starter_name=s.starter_name,
                lineup_slot=s.lineup_slot,
                bench_score=s.bench_score,
                starter_score=s.starter_score,
                margin_pct=s.margin_pct,
                message=s.message,
                bench_last3=s.bench.last3_avg,
                bench_season=s.bench.season_avg,
                bench_matchup_adj=s.bench.matchup_adjusted_avg,
                starter_last3=s.starter.last3_avg,
                starter_season=s.starter.season_avg,
                starter_matchup_adj=s.starter.matchup_adjusted_avg,
            )
            for s in suggestions
        ],
    )
