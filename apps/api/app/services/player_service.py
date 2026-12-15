from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, joinedload

from app.core.ttl_cache import TtlCache
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.schemas.player import PlayerDetail, PlayerListResponse, PlayerSummary
from app.services.season import current_season

_LIST_CACHE_TTL = 60.0
_list_cache: TtlCache[PlayerListResponse] = TtlCache(_LIST_CACHE_TTL)


def clear_list_cache() -> None:
    _list_cache.clear()


def _to_summary(player: Player) -> PlayerSummary:
    return PlayerSummary(
        id=player.id,
        name=player.name,
        position=player.position,
        team_abbreviation=player.team.abbreviation if player.team else None,
        status=player.status,
        headshot_url=player.headshot_url,
        injury_status=player.injury_status,
        bye_week=player.team.bye_week if player.team else None,
    )


def list_players(
    db: Session,
    *,
    q: str | None,
    position: str | None = None,
    include_inactive: bool = False,
    page: int,
    page_size: int,
) -> PlayerListResponse:
    season = current_season(db)
    cache_key = (
        (q or "").strip().lower(),
        position,
        include_inactive,
        page,
        page_size,
        season,
    )
    cached = _list_cache.get(cache_key)
    if cached is not None:
        return cached

    filters = []
    if not include_inactive:
        filters.append(Player.is_active.is_(True))
    if position:
        filters.append(Player.position == position)
    if q:
        filters.append(Player.name.ilike(f"%{q.strip()}%"))

    total = db.scalar(select(func.count()).select_from(Player).where(*filters)) or 0

    stmt = select(Player).options(joinedload(Player.team)).where(*filters)
    if q:
        stmt = stmt.order_by(Player.name)
    else:
        season_stat = and_(
            PlayerSeasonStat.player_id == Player.id,
            PlayerSeasonStat.season == season,
        )
        stmt = stmt.outerjoin(PlayerSeasonStat, season_stat).order_by(
            PlayerSeasonStat.fpts_ppr.desc().nulls_last(), Player.name
        )

    offset = (page - 1) * page_size
    players = db.scalars(stmt.offset(offset).limit(page_size)).all()

    result = PlayerListResponse(
        items=[_to_summary(p) for p in players],
        total=total,
        page=page,
        page_size=page_size,
    )
    _list_cache.set(cache_key, result)
    return result


def get_player_detail(
    db: Session,
    player_id: UUID,
    *,
    game_log_limit: int = 10,
) -> PlayerDetail:
    player = db.scalar(
        select(Player).options(joinedload(Player.team)).where(Player.id == player_id)
    )
    if not player:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")

    oldest_season = current_season(db) - 1
    season_stats = db.scalars(
        select(PlayerSeasonStat)
        .where(PlayerSeasonStat.player_id == player_id, PlayerSeasonStat.season >= oldest_season)
        .order_by(PlayerSeasonStat.season.desc())
    ).all()

    game_logs = db.scalars(
        select(PlayerGameLog)
        .where(
            PlayerGameLog.player_id == player_id,
            PlayerGameLog.season >= oldest_season,
            PlayerGameLog.season_type == "REG",
        )
        .order_by(PlayerGameLog.season.desc(), PlayerGameLog.week.desc())
        .limit(game_log_limit)
    ).all()

    summary = _to_summary(player)
    return PlayerDetail(
        **summary.model_dump(),
        external_id=player.external_id,
        season_stats=list(season_stats),
        recent_game_logs=list(game_logs),
    )
