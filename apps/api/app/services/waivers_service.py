"""Sleeper trending adds/drops, mapped onto our player DB."""

from __future__ import annotations

import logging
import time
from statistics import mean
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.crypto import EncryptionNotConfigured, decrypt_secret
from app.models.fantasy_connection import FantasyConnection
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.user import User
from app.schemas.waivers import TrendingPlayer, TrendingResponse
from app.services.analytics_service import PRESET_BY_METRIC, find_next_opponent, to_float
from app.services.connections_service import active_connection
from app.services.platforms import espn as espn_platform
from app.services.platforms.espn import EspnAuthError, EspnError
from app.services.platforms.sleeper import SleeperClient, SleeperError, SleeperTrendingPlayer
from app.services.season import current_season
from app.services.team_service import METRIC_BY_PRESET

logger = logging.getLogger(__name__)

TRENDING_CACHE_SECONDS = 60 * 60
_trending_cache: dict[tuple[str, int, int], tuple[float, list[SleeperTrendingPlayer]]] = {}


def clear_trending_cache() -> None:
    _trending_cache.clear()


def _cached_trending(
    kind: Literal["add", "drop"],
    *,
    lookback_hours: int,
    limit: int,
    client: SleeperClient,
) -> list[SleeperTrendingPlayer]:
    key = (kind, lookback_hours, limit)
    hit = _trending_cache.get(key)
    if hit and time.monotonic() - hit[0] < TRENDING_CACHE_SECONDS:
        return hit[1]
    rows = client.get_trending(kind, lookback_hours=lookback_hours, limit=limit)
    _trending_cache[key] = (time.monotonic(), rows)
    return rows


def _avg(values: list[float]) -> float | None:
    return round(mean(values), 2) if values else None


def _player_avgs(
    logs: list[PlayerGameLog], metric: str
) -> tuple[float | None, float | None]:
    values = [v for log in logs if (v := to_float(log.stats.get(metric))) is not None]
    return _avg(values), _avg(values[-3:])


def _sleeper_rostered_player_ids(
    db: Session, connection: FantasyConnection, client: SleeperClient
) -> set[UUID]:
    try:
        rosters = client.get_rosters(connection.league_id)
    except SleeperError as exc:
        logger.warning("Could not load Sleeper league rosters: %s", exc)
        return set()
    sleeper_ids = {sid for roster in rosters for sid in roster.players}
    if not sleeper_ids:
        return set()
    return set(
        db.scalars(select(Player.id).where(Player.sleeper_id.in_(sleeper_ids))).all()
    )


def _espn_rostered_player_ids(
    db: Session, connection: FantasyConnection
) -> set[UUID]:
    try:
        espn_s2 = decrypt_secret(connection.espn_s2_encrypted)
        swid = decrypt_secret(connection.swid_encrypted)
        rostered = espn_platform.list_league_rostered(
            connection.league_id,
            connection.season,
            espn_s2=espn_s2,
            swid=swid,
        )
    except EspnAuthError:
        connection.needs_reauth = True
        db.commit()
        logger.warning("ESPN league roster fetch needs re-auth for %s", connection.id)
        return set()
    except (EspnError, EncryptionNotConfigured) as exc:
        logger.warning("Could not load ESPN league rosters: %s", exc)
        return set()

    ids: set[UUID] = set()
    if rostered.espn_ids:
        ids.update(
            db.scalars(select(Player.id).where(Player.espn_id.in_(rostered.espn_ids))).all()
        )
    if rostered.dst_teams:
        for player in db.scalars(
            select(Player)
            .options(joinedload(Player.team))
            .where(Player.position == "DST", Player.is_active.is_(True))
        ).all():
            abbr = player.team.abbreviation if player.team else None
            if abbr and abbr.upper() in rostered.dst_teams:
                ids.add(player.id)
    return ids


def league_rostered_player_ids(
    db: Session,
    connection: FantasyConnection | None,
    *,
    sleeper_client: SleeperClient | None = None,
) -> set[UUID]:
    if connection is None:
        return set()
    if connection.platform == "sleeper":
        client = sleeper_client or SleeperClient()
        try:
            return _sleeper_rostered_player_ids(db, connection, client)
        finally:
            if sleeper_client is None:
                client.close()
    if connection.platform == "espn":
        return _espn_rostered_player_ids(db, connection)
    return set()


def trending(
    db: Session,
    user: User | None,
    *,
    kind: Literal["add", "drop"] = "add",
    lookback_hours: int = 24,
    limit: int = 25,
    available_only: bool = False,
    sleeper_client: SleeperClient | None = None,
) -> TrendingResponse:
    client = sleeper_client or SleeperClient()
    owned_client = sleeper_client is None
    try:
        rows = _cached_trending(
            kind, lookback_hours=lookback_hours, limit=limit, client=client
        )
        connection = active_connection(db, user.id) if user else None
        rostered_ids = league_rostered_player_ids(
            db, connection, sleeper_client=client
        )

        sleeper_ids = [r.player_id for r in rows]
        players = (
            db.scalars(
                select(Player)
                .options(joinedload(Player.team))
                .where(Player.sleeper_id.in_(sleeper_ids or ["__none__"]))
            ).all()
            if sleeper_ids
            else []
        )
        by_sleeper = {p.sleeper_id: p for p in players if p.sleeper_id}

        season = current_season(db)
        preset = connection.scoring_preset if connection else "ppr"
        metric = METRIC_BY_PRESET.get(preset, "fpts_ppr")
        matched_ids = [by_sleeper[r.player_id].id for r in rows if r.player_id in by_sleeper]
        logs_by_player: dict[UUID, list[PlayerGameLog]] = {pid: [] for pid in matched_ids}
        if matched_ids:
            logs = db.scalars(
                select(PlayerGameLog)
                .where(
                    PlayerGameLog.player_id.in_(matched_ids),
                    PlayerGameLog.season == season,
                    PlayerGameLog.season_type == "REG",
                )
                .order_by(PlayerGameLog.week)
            ).all()
            for log in logs:
                logs_by_player.setdefault(log.player_id, []).append(log)

        items: list[TrendingPlayer] = []
        for row in rows:
            player = by_sleeper.get(row.player_id)
            if player is None:
                continue
            rostered = player.id in rostered_ids
            if available_only and rostered:
                continue
            season_avg, last3_avg = _player_avgs(logs_by_player.get(player.id, []), metric)
            next_opp = find_next_opponent(
                db,
                player=player,
                season=season,
                preset=PRESET_BY_METRIC.get(metric, preset),
            )
            items.append(
                TrendingPlayer(
                    player_id=player.id,
                    name=player.name,
                    position=player.position,
                    team=player.team.abbreviation if player.team else None,
                    headshot_url=player.headshot_url,
                    injury_status=player.injury_status,
                    bye_week=player.team.bye_week if player.team else None,
                    count=row.count,
                    season_avg=season_avg,
                    last3_avg=last3_avg,
                    next_opponent=next_opp.abbreviation if next_opp else None,
                    next_opponent_rank_vs_pos=(
                        next_opp.defense_rank if next_opp else None
                    ),
                    rostered_in_league=rostered,
                )
            )

        return TrendingResponse(
            type=kind,
            lookback_hours=lookback_hours,
            season=season,
            scoring=preset,
            has_active_league=connection is not None,
            items=items,
        )
    finally:
        if owned_client:
            client.close()
