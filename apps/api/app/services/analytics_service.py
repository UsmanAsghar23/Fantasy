from statistics import mean
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.schemas.analytics import GameTrendPoint, PlayerAnalytics

NFL_METRIC_KEYS = [
    "fantasy_points_ppr",
    "fantasy_points",
    "passing_yards",
    "rushing_yards",
    "receiving_yards",
    "receptions",
]
NBA_METRIC_KEYS = ["pts", "points", "fantasy_points"]


def _metric_keys_for_sport(sport: str) -> list[str]:
    return NBA_METRIC_KEYS if sport.lower() == "nba" else NFL_METRIC_KEYS


def _pick_metric_key(sport: str, stats: dict) -> str | None:
    for key in _metric_keys_for_sport(sport):
        if key in stats and _to_float(stats[key]) is not None:
            return key
    for key, val in stats.items():
        if _to_float(val) is not None:
            return key
    return None


def _to_float(value: object) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _metric_label(key: str) -> str:
    return key.replace("_", " ").title()


def _extract_value(stats: dict, metric_key: str) -> float | None:
    return _to_float(stats.get(metric_key))


def get_player_analytics(
    db: Session,
    player_id: UUID,
    *,
    last_n: int = 5,
    chart_games: int = 10,
) -> PlayerAnalytics:
    player = db.scalar(
        select(Player)
        .options(joinedload(Player.sport), joinedload(Player.team))
        .where(Player.id == player_id)
    )
    if not player:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")

    sport_code = player.sport.code
    game_logs = db.scalars(
        select(PlayerGameLog)
        .where(PlayerGameLog.player_id == player_id)
        .order_by(PlayerGameLog.game_date.desc())
        .limit(max(chart_games, last_n))
    ).all()

    latest_season = db.scalar(
        select(PlayerSeasonStat)
        .where(PlayerSeasonStat.player_id == player_id)
        .order_by(PlayerSeasonStat.season.desc())
        .limit(1)
    )

    metric_key: str | None = None
    if latest_season and latest_season.stats:
        metric_key = _pick_metric_key(sport_code, latest_season.stats)
    if not metric_key and game_logs:
        for log in game_logs:
            metric_key = _pick_metric_key(sport_code, log.stats)
            if metric_key:
                break
    if not metric_key:
        metric_key = _metric_keys_for_sport(sport_code)[0]

    recent_values: list[float] = []
    chart_points: list[GameTrendPoint] = []
    for log in reversed(game_logs[:chart_games]):
        val = _extract_value(log.stats, metric_key)
        if val is None:
            continue
        chart_points.append(
            GameTrendPoint(
                game_date=log.game_date,
                opponent_abbreviation=log.opponent_abbreviation,
                value=round(val, 2),
            )
        )

    for log in game_logs[:last_n]:
        val = _extract_value(log.stats, metric_key)
        if val is not None:
            recent_values.append(val)

    rolling_average = round(mean(recent_values), 2) if recent_values else None

    season_average_per_game: float | None = None
    if latest_season and latest_season.games_played > 0:
        season_total = _extract_value(latest_season.stats, metric_key)
        if season_total is not None:
            season_average_per_game = round(
                season_total / latest_season.games_played,
                2,
            )

    trend_vs_season: float | None = None
    if rolling_average is not None and season_average_per_game is not None:
        trend_vs_season = round(rolling_average - season_average_per_game, 2)

    position_percentile, position_rank, position_total = _position_rank(
        db,
        player=player,
        metric_key=metric_key,
        season=latest_season.season if latest_season else None,
    )

    return PlayerAnalytics(
        player_id=player.id,
        sport=sport_code,
        position=player.position,
        metric_key=metric_key,
        metric_label=_metric_label(metric_key),
        last_n_games=last_n,
        rolling_average=rolling_average,
        season_average_per_game=season_average_per_game,
        trend_vs_season=trend_vs_season,
        position_percentile=position_percentile,
        position_rank=position_rank,
        position_total=position_total,
        chart_points=chart_points,
    )


def _position_rank(
    db: Session,
    *,
    player: Player,
    metric_key: str,
    season: int | None,
) -> tuple[float | None, int | None, int | None]:
    if not player.position or season is None:
        return None, None, None

    rows = db.scalars(
        select(PlayerSeasonStat)
        .join(Player, PlayerSeasonStat.player_id == Player.id)
        .where(
            Player.sport_id == player.sport_id,
            Player.position == player.position,
            PlayerSeasonStat.season == season,
            PlayerSeasonStat.games_played > 0,
        )
    ).all()

    per_game: list[tuple[UUID, float]] = []
    for row in rows:
        total = _extract_value(row.stats, metric_key)
        if total is None:
            continue
        per_game.append((row.player_id, total / row.games_played))

    if len(per_game) < 2:
        return None, None, len(per_game) or None

    player_value = next((v for pid, v in per_game if pid == player.id), None)
    if player_value is None:
        return None, None, len(per_game)

    values = sorted(v for _, v in per_game)
    below = sum(1 for v in values if v < player_value)
    percentile = round(100 * below / len(values), 1)
    rank = len(values) - below  # 1 = best
    return percentile, rank, len(values)
