from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.analytics import PlayerAnalytics
from app.schemas.compare import CompareMetric, PlayerComparison
from app.schemas.player import PlayerDetail, PlayerListResponse, Position
from app.services import analytics_service, compare_service, player_service

router = APIRouter(prefix="/players", tags=["players"])


@router.get("", response_model=PlayerListResponse)
def search_players(
    q: str | None = Query(default=None, description="Search player name"),
    position: Position | None = Query(default=None),
    include_inactive: bool = Query(default=False, description="Include players not on a roster"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> PlayerListResponse:
    return player_service.list_players(
        db,
        q=q,
        position=position,
        include_inactive=include_inactive,
        page=page,
        page_size=page_size,
    )


@router.get("/compare", response_model=PlayerComparison)
def compare_players(
    ids: str = Query(default="", description="1-4 comma-separated player ids"),
    metric: CompareMetric = Query(default="fpts_ppr"),
    season: int | None = Query(default=None, ge=1999, le=2100, description="Defaults to current"),
    last_n: int | None = Query(
        default=None, ge=1, le=18, description="Only the last N completed weeks"
    ),
    db: Session = Depends(get_db),
) -> PlayerComparison:
    return compare_service.compare_players(
        db,
        compare_service.parse_ids(ids),
        metric=metric,
        season=season,
        last_n=last_n,
    )


@router.get("/{player_id}/analytics", response_model=PlayerAnalytics)
def get_player_analytics(
    player_id: UUID,
    metric: str = Query(
        default=analytics_service.DEFAULT_METRIC,
        pattern=r"^[a-z0-9_]+$",
        max_length=64,
        description="Stat key to chart, e.g. fpts_ppr, fpts_half, fpts_std, receiving_yards",
    ),
    last_n: int = Query(default=5, ge=1, le=20),
    chart_games: int = Query(default=10, ge=1, le=30),
    db: Session = Depends(get_db),
) -> PlayerAnalytics:
    return analytics_service.get_player_analytics(
        db,
        player_id,
        metric=metric,
        last_n=last_n,
        chart_games=chart_games,
    )


@router.get("/{player_id}", response_model=PlayerDetail)
def get_player(
    player_id: UUID,
    game_log_limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> PlayerDetail:
    return player_service.get_player_detail(db, player_id, game_log_limit=game_log_limit)
