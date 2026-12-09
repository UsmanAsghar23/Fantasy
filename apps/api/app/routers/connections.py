from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.deps.auth import get_current_user
from app.models.user import User
from app.schemas.connections import (
    ConnectionOut,
    EspnConnectRequest,
    EspnTeamsRequest,
    EspnTeamsResponse,
    SleeperConnectRequest,
    SleeperLookupRequest,
    SleeperLookupResponse,
    SyncResult,
)
from app.services import connections_service

router = APIRouter(prefix="/connections", tags=["connections"])


@router.get("", response_model=list[ConnectionOut])
def list_connections(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ConnectionOut]:
    return connections_service.list_connections(db, current_user)


@router.post("/sleeper/lookup", response_model=SleeperLookupResponse)
def sleeper_lookup(
    body: SleeperLookupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SleeperLookupResponse:
    _ = current_user  # auth required; lookup itself is public on Sleeper
    return connections_service.lookup_sleeper(db, body.username)


@router.post("/sleeper", response_model=SyncResult)
def sleeper_connect(
    body: SleeperConnectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SyncResult:
    return connections_service.connect_sleeper(
        db, current_user, username=body.username, league_id=body.league_id
    )


@router.post("/espn/teams", response_model=EspnTeamsResponse)
def espn_teams(
    body: EspnTeamsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> EspnTeamsResponse:
    _ = current_user
    return connections_service.list_espn_teams(
        db,
        league_id=body.league_id,
        season=body.season,
        espn_s2=body.espn_s2,
        swid=body.swid,
    )


@router.post("/espn", response_model=SyncResult)
def espn_connect(
    body: EspnConnectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SyncResult:
    return connections_service.connect_espn(
        db,
        current_user,
        league_id=body.league_id,
        team_id=body.team_id,
        season=body.season,
        espn_s2=body.espn_s2,
        swid=body.swid,
    )


@router.post("/{connection_id}/sync", response_model=SyncResult)
def sync_connection(
    connection_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SyncResult:
    return connections_service.sync_connection(db, current_user, connection_id)


@router.post("/{connection_id}/activate", response_model=ConnectionOut)
def activate_connection(
    connection_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConnectionOut:
    return connections_service.activate_connection(db, current_user, connection_id)


@router.delete("/{connection_id}", status_code=204)
def delete_connection(
    connection_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    connections_service.delete_connection(db, current_user, connection_id)
