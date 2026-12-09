"""Fantasy league connections: Sleeper lookup/connect/sync, and the shared connection CRUD."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.models.fantasy_connection import FantasyConnection
from app.models.player import Player
from app.models.roster_entry import RosterEntry
from app.models.user import User
from app.schemas.connections import (
    ConnectionOut,
    SleeperLeagueOption,
    SleeperLookupResponse,
    SyncResult,
)
from app.services.platforms.sleeper import (
    SleeperClient,
    SleeperError,
    SleeperNotFound,
    SleeperRoster,
    starting_slots,
)
from app.services.season import current_season

logger = logging.getLogger(__name__)


def _http_from_sleeper(exc: SleeperError) -> HTTPException:
    if isinstance(exc, SleeperNotFound):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))


def connection_out(connection: FantasyConnection) -> ConnectionOut:
    return ConnectionOut(
        id=connection.id,
        platform=connection.platform,
        platform_username=connection.platform_username,
        league_id=connection.league_id,
        league_name=connection.league_name,
        season=connection.season,
        team_name=connection.team_name,
        scoring_preset=connection.scoring_preset,  # type: ignore[arg-type]
        roster_positions=list(connection.roster_positions or []),
        is_active_league=connection.is_active_league,
        last_synced_at=connection.last_synced_at,
        created_at=connection.created_at,
        roster_size=len(connection.roster_entries),
    )


def _get_owned(
    db: Session, user: User, connection_id: uuid.UUID
) -> FantasyConnection:
    connection = db.scalar(
        select(FantasyConnection)
        .where(FantasyConnection.id == connection_id, FantasyConnection.user_id == user.id)
        .options(joinedload(FantasyConnection.roster_entries))
    )
    if not connection:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Connection not found")
    return connection


def active_connection(db: Session, user_id: uuid.UUID) -> FantasyConnection | None:
    return db.scalars(
        select(FantasyConnection)
        .where(
            FantasyConnection.user_id == user_id,
            FantasyConnection.is_active_league.is_(True),
        )
        .options(joinedload(FantasyConnection.roster_entries))
        .limit(1)
    ).unique().first()


def list_connections(db: Session, user: User) -> list[ConnectionOut]:
    rows = db.scalars(
        select(FantasyConnection)
        .where(FantasyConnection.user_id == user.id)
        .options(joinedload(FantasyConnection.roster_entries))
        .order_by(FantasyConnection.created_at.desc())
    ).unique().all()
    return [connection_out(c) for c in rows]


def delete_connection(db: Session, user: User, connection_id: uuid.UUID) -> None:
    connection = _get_owned(db, user, connection_id)
    was_active = connection.is_active_league
    db.delete(connection)
    db.flush()
    if was_active:
        next_one = db.scalar(
            select(FantasyConnection)
            .where(FantasyConnection.user_id == user.id)
            .order_by(FantasyConnection.created_at.desc())
            .limit(1)
        )
        if next_one:
            next_one.is_active_league = True
    db.commit()


def activate_connection(db: Session, user: User, connection_id: uuid.UUID) -> ConnectionOut:
    connection = _get_owned(db, user, connection_id)
    db.execute(
        update(FantasyConnection)
        .where(FantasyConnection.user_id == user.id)
        .values(is_active_league=False)
    )
    connection.is_active_league = True
    db.commit()
    db.refresh(connection)
    return connection_out(connection)


def lookup_sleeper(
    db: Session,
    username: str,
    *,
    client: SleeperClient | None = None,
) -> SleeperLookupResponse:
    season = current_season(db)
    owned = client is None
    client = client or SleeperClient()
    try:
        user = client.get_user(username)
        leagues = client.get_leagues(user.user_id, season)
    except SleeperError as exc:
        raise _http_from_sleeper(exc) from exc
    finally:
        if owned:
            client.close()
    return SleeperLookupResponse(
        username=user.username,
        display_name=user.display_name,
        season=season,
        leagues=[
            SleeperLeagueOption(
                league_id=league.league_id,
                name=league.name,
                size=league.total_rosters,
                scoring_preset=league.scoring_preset,  # type: ignore[arg-type]
                season=league.season,
            )
            for league in leagues
        ],
    )


def connect_sleeper(
    db: Session,
    user: User,
    *,
    username: str,
    league_id: str,
    client: SleeperClient | None = None,
) -> SyncResult:
    owned = client is None
    client = client or SleeperClient()
    try:
        sleeper_user = client.get_user(username)
        league = client.get_league(league_id)
    except SleeperError as exc:
        if owned:
            client.close()
        raise _http_from_sleeper(exc) from exc

    connection = db.scalar(
        select(FantasyConnection).where(
            FantasyConnection.user_id == user.id,
            FantasyConnection.platform == "sleeper",
            FantasyConnection.league_id == league_id,
            FantasyConnection.season == league.season,
        )
    )
    is_first = (
        db.scalar(
            select(FantasyConnection.id).where(FantasyConnection.user_id == user.id).limit(1)
        )
        is None
    )
    if connection is None:
        connection = FantasyConnection(
            id=uuid.uuid4(),
            user_id=user.id,
            platform="sleeper",
            is_active_league=is_first,
        )
        db.add(connection)

    connection.platform_user_id = sleeper_user.user_id
    connection.platform_username = sleeper_user.username
    connection.league_id = league.league_id
    connection.league_name = league.name
    connection.season = league.season
    connection.scoring_preset = league.scoring_preset
    connection.roster_positions = league.roster_positions

    try:
        result = _sync_sleeper_roster(db, connection, client=client)
        db.commit()
        db.refresh(connection)
        return result
    except Exception:
        db.rollback()
        raise
    finally:
        if owned:
            client.close()


def sync_connection(
    db: Session,
    user: User,
    connection_id: uuid.UUID,
    *,
    client: SleeperClient | None = None,
) -> SyncResult:
    connection = _get_owned(db, user, connection_id)
    if connection.platform != "sleeper":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Sync for {connection.platform} is not implemented yet",
        )
    owned = client is None
    client = client or SleeperClient()
    try:
        result = _sync_sleeper_roster(db, connection, client=client)
        db.commit()
        db.refresh(connection)
        return result
    except Exception:
        db.rollback()
        raise
    finally:
        if owned:
            client.close()


def sync_all_connections(db: Session, *, client: SleeperClient | None = None) -> int:
    """Refresh every Sleeper connection. One failed league is logged; the rest still run."""
    rows = db.scalars(
        select(FantasyConnection).where(FantasyConnection.platform == "sleeper")
    ).all()
    if not rows:
        return 0
    owned = client is None
    client = client or SleeperClient()
    synced = 0
    try:
        for connection in rows:
            try:
                _sync_sleeper_roster(db, connection, client=client)
                db.commit()
                synced += 1
            except Exception:
                db.rollback()
                logger.exception(
                    "Failed to sync connection %s (league %s)",
                    connection.id,
                    connection.league_id,
                )
    finally:
        if owned:
            client.close()
    return synced


def _team_name(users: dict, user_id: str | None, roster: SleeperRoster) -> str | None:
    if not user_id:
        return None
    body = users.get(user_id) or {}
    meta = body.get("metadata") or {}
    return meta.get("team_name") or body.get("display_name") or body.get("username")


def _classify_slots(
    roster: SleeperRoster, roster_positions: list[str]
) -> dict[str, tuple[str, str | None]]:
    """sleeper_player_id -> (slot, lineup_slot). Later writes win for a player listed twice."""
    starts = starting_slots(roster_positions)
    classified: dict[str, tuple[str, str | None]] = {}

    for sid in roster.players:
        classified[sid] = ("bench", None)
    for sid in roster.taxi:
        classified[sid] = ("taxi", "TAXI")
    for sid in roster.reserve:
        classified[sid] = ("ir", "IR")
    for index, sid in enumerate(roster.starters):
        if sid in (None, "", "0"):
            continue
        lineup = starts[index] if index < len(starts) else None
        classified[sid] = ("starter", lineup)
    return classified


def _sync_sleeper_roster(
    db: Session,
    connection: FantasyConnection,
    *,
    client: SleeperClient,
) -> SyncResult:
    try:
        league = client.get_league(connection.league_id)
        rosters = client.get_rosters(connection.league_id)
        users = client.get_league_users(connection.league_id)
    except SleeperError as exc:
        raise _http_from_sleeper(exc) from exc

    user_id = connection.platform_user_id
    roster = next((r for r in rosters if user_id and r.is_owned_by(user_id)), None)
    if roster is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No roster for this Sleeper user in that league",
        )

    connection.league_name = league.name
    connection.season = league.season
    connection.scoring_preset = league.scoring_preset
    connection.roster_positions = league.roster_positions
    connection.team_external_id = str(roster.roster_id)
    connection.team_name = _team_name(users, user_id, roster)
    connection.last_synced_at = datetime.now(UTC)

    classified = _classify_slots(roster, league.roster_positions)
    sleeper_ids = list(classified)
    players = {
        p.sleeper_id: p
        for p in db.scalars(select(Player).where(Player.sleeper_id.in_(sleeper_ids))).all()
        if p.sleeper_id
    }

    unmatched = [sid for sid in sleeper_ids if sid not in players]
    if unmatched:
        logger.info(
            "Connection %s: %d unmatched Sleeper ids (e.g. %s)",
            connection.id,
            len(unmatched),
            unmatched[:5],
        )

    connection.roster_entries.clear()
    db.flush()
    for sid, (slot, lineup_slot) in classified.items():
        player = players.get(sid)
        if not player:
            continue
        connection.roster_entries.append(
            RosterEntry(
                id=uuid.uuid4(),
                player_id=player.id,
                slot=slot,
                lineup_slot=lineup_slot,
            )
        )
    db.flush()
    return SyncResult(
        connection=connection_out(connection),
        rostered=len(connection.roster_entries),
        unmatched_player_ids=unmatched,
    )
