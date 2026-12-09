"""Active-league roster view for My Team."""

from __future__ import annotations

from statistics import mean
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.roster_entry import RosterEntry
from app.models.user import User
from app.schemas.team import MyTeam, TeamPlayer
from app.services.analytics_service import PRESET_BY_METRIC, find_next_opponent, to_float
from app.services.connections_service import active_connection, connection_out
from app.services.season import current_season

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


def get_my_team(db: Session, user: User) -> MyTeam:
    connection = active_connection(db, user.id)
    if not connection:
        return MyTeam(connection=None, metric="fpts_ppr", starters=[], bench=[], ir=[], taxi=[])

    metric = METRIC_BY_PRESET.get(connection.scoring_preset, "fpts_ppr")
    preset = PRESET_BY_METRIC.get(metric, connection.scoring_preset)
    season = current_season(db)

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

    grouped: dict[str, list[TeamPlayer]] = {slot: [] for slot in SLOT_ORDER}
    for entry in entries:
        player = entry.player
        season_avg, last3_avg = _player_avgs(logs_by_player, player.id, metric)
        next_opp = find_next_opponent(db, player=player, season=season, preset=preset)
        grouped.setdefault(entry.slot, []).append(
            TeamPlayer(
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
            )
        )

    def _sort_key(p: TeamPlayer) -> tuple:
        # Keep starters in lineup order when we know the slot; otherwise by name.
        if p.slot == "starter" and p.lineup_slot:
            order = list(connection.roster_positions or [])
            try:
                return (0, order.index(p.lineup_slot), p.name)
            except ValueError:
                return (1, 0, p.name)
        return (2, 0, p.name)

    for slot in grouped:
        grouped[slot].sort(key=_sort_key)

    # Re-load for roster_size (entries may have been lazy).
    db.refresh(connection)
    return MyTeam(
        connection=connection_out(connection),
        metric=metric,
        starters=grouped.get("starter", []),
        bench=grouped.get("bench", []),
        ir=grouped.get("ir", []),
        taxi=grouped.get("taxi", []),
    )
