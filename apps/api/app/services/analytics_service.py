from statistics import mean
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.defense_vs_position import DefenseVsPosition
from app.models.game import Game
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.schemas.analytics import GameTrendPoint, NextOpponent, PlayerAnalytics
from app.services.season import current_season

DEFAULT_METRIC = "fpts_ppr"
METRIC_LABELS = {
    "fpts_ppr": "Fantasy points (PPR)",
    "fpts_half": "Fantasy points (half PPR)",
    "fpts_std": "Fantasy points (standard)",
    "targets": "Targets",
    "receptions": "Receptions",
    "receiving_yards": "Receiving yards",
    "carries": "Carries",
    "rushing_yards": "Rushing yards",
    "passing_yards": "Passing yards",
    "passing_tds": "Passing TDs",
    "rushing_tds": "Rushing TDs",
    "receiving_tds": "Receiving TDs",
    "fg_made": "Field goals made",
}
PRESET_BY_METRIC = {"fpts_ppr": "ppr", "fpts_half": "half", "fpts_std": "std"}


def to_float(value: object) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def metric_label(key: str) -> str:
    return METRIC_LABELS.get(key, key.replace("_", " ").capitalize())


def get_player_analytics(
    db: Session,
    player_id: UUID,
    *,
    metric: str = DEFAULT_METRIC,
    last_n: int = 5,
    chart_games: int = 10,
) -> PlayerAnalytics:
    player = db.scalar(
        select(Player).options(joinedload(Player.team)).where(Player.id == player_id)
    )
    if not player:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")

    season = current_season(db)
    game_logs = db.scalars(
        select(PlayerGameLog)
        .where(
            PlayerGameLog.player_id == player_id,
            PlayerGameLog.season >= season - 1,
            PlayerGameLog.season_type == "REG",
        )
        .order_by(PlayerGameLog.season.desc(), PlayerGameLog.week.desc())
        .limit(max(chart_games, last_n))
    ).all()

    latest_season = db.scalar(
        select(PlayerSeasonStat)
        .where(PlayerSeasonStat.player_id == player_id, PlayerSeasonStat.season >= season - 1)
        .order_by(PlayerSeasonStat.season.desc())
        .limit(1)
    )

    chart_points: list[GameTrendPoint] = []
    for log in reversed(game_logs[:chart_games]):
        val = to_float(log.stats.get(metric))
        if val is None:
            continue
        chart_points.append(
            GameTrendPoint(
                season=log.season,
                week=log.week,
                opponent=log.opponent_abbreviation,
                value=round(val, 2),
            )
        )

    recent_values = [
        v for log in game_logs[:last_n] if (v := to_float(log.stats.get(metric))) is not None
    ]
    rolling_average = round(mean(recent_values), 2) if recent_values else None

    season_average_per_game: float | None = None
    if latest_season and latest_season.games_played > 0:
        season_total = to_float(latest_season.stats.get(metric))
        if season_total is not None:
            season_average_per_game = round(season_total / latest_season.games_played, 2)

    trend_vs_season: float | None = None
    if rolling_average is not None and season_average_per_game is not None:
        trend_vs_season = round(rolling_average - season_average_per_game, 2)

    position_percentile, rank, position_total = position_rank(
        db,
        player=player,
        metric=metric,
        season=latest_season.season if latest_season else None,
    )

    return PlayerAnalytics(
        player_id=player.id,
        position=player.position,
        metric_key=metric,
        metric_label=metric_label(metric),
        last_n_games=last_n,
        rolling_average=rolling_average,
        season_average_per_game=season_average_per_game,
        trend_vs_season=trend_vs_season,
        position_percentile=position_percentile,
        position_rank=rank,
        position_total=position_total,
        chart_points=chart_points,
        next_opponent=find_next_opponent(
            db, player=player, season=season, preset=PRESET_BY_METRIC.get(metric, "ppr")
        ),
    )


def position_rank(
    db: Session,
    *,
    player: Player,
    metric: str,
    season: int | None,
) -> tuple[float | None, int | None, int | None]:
    if not player.position or season is None:
        return None, None, None

    rows = db.scalars(
        select(PlayerSeasonStat)
        .join(Player, PlayerSeasonStat.player_id == Player.id)
        .where(
            Player.is_active.is_(True),
            Player.position == player.position,
            PlayerSeasonStat.season == season,
            PlayerSeasonStat.games_played > 0,
        )
    ).all()

    per_game: list[tuple[UUID, float]] = []
    for row in rows:
        total = to_float(row.stats.get(metric))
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


def find_next_opponent(
    db: Session,
    *,
    player: Player,
    season: int,
    preset: str,
) -> NextOpponent | None:
    if not player.team:
        return None
    abbr = player.team.abbreviation
    game = db.scalar(
        select(Game)
        .where(
            Game.season == season,
            or_(Game.home_team == abbr, Game.away_team == abbr),
            Game.home_score.is_(None),
        )
        .order_by(Game.week, Game.kickoff)
        .limit(1)
    )
    if not game:
        return None

    is_home = game.home_team == abbr
    opponent = game.away_team if is_home else game.home_team
    dvp = db.scalar(
        select(DefenseVsPosition).where(
            DefenseVsPosition.season == season,
            DefenseVsPosition.team == opponent,
            DefenseVsPosition.position == player.position,
        )
    )
    rank_total = None
    if dvp:
        rank_total = db.scalar(
            select(func.count())
            .select_from(DefenseVsPosition)
            .where(
                DefenseVsPosition.season == season,
                DefenseVsPosition.position == player.position,
            )
        )
    return NextOpponent(
        abbreviation=opponent,
        week=game.week,
        home_away="H" if is_home else "A",
        kickoff=game.kickoff,
        defense_rank=getattr(dvp, f"rank_{preset}") if dvp else None,
        defense_fpts_allowed=getattr(dvp, f"fpts_allowed_{preset}") if dvp else None,
        rank_total=rank_total,
    )
