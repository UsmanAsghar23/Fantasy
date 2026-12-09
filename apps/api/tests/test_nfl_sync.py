import uuid

import polars as pl
import pytest
from sqlalchemy import func, select

from app.models.defense_vs_position import DefenseVsPosition
from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from app.models.player_season_stat import PlayerSeasonStat
from app.models.team import Team
from app.services.sync.nfl_sync import (
    bye_weeks,
    current_roster,
    defense_vs_position_rows,
    game_rows,
    match_sleeper,
    sync_nfl,
)
from tests import nflverse_fixtures as fx


def _sync(db_session, source=None):
    return sync_nfl(
        db_session,
        season=fx.SEASON,
        source=source or fx.FakeSource(),
        sleeper_loader=lambda: fx.SLEEPER_PLAYERS,
    )


def _player(db_session, external_id: str) -> Player:
    return db_session.scalar(select(Player).where(Player.external_id == external_id))


def test_current_roster_keeps_latest_week_per_team_at_fantasy_positions():
    roster = current_roster(fx.rosters())
    # BBB's latest week is 1 (bye in week 2); cut/retired, non-fantasy and
    # earlier-week rows are dropped.
    assert sorted(roster["gsis_id"].to_list()) == ["T-A1", "T-A2", "T-A3", "T-B1", "T-B2", "T-C1"]


def test_bye_weeks():
    assert bye_weeks(fx.schedules(), fx.SEASON) == {"AAA": 3, "BBB": 2, "CCC": 3, "DDD": 2}


def test_defense_vs_position_ranks_fewest_allowed_first():
    rows = defense_vs_position_rows(fx.weekly(), game_rows(fx.schedules()), fx.SEASON)
    assert len(rows) == 4 * 5
    by_key = {(r["team"], r["position"]): r for r in rows}

    assert by_key[("BBB", "QB")]["fpts_allowed_ppr"] == 18.0
    assert by_key[("CCC", "QB")]["fpts_allowed_ppr"] == 4.5
    assert {t: by_key[(t, "QB")]["rank_ppr"] for t in fx.TEAMS} == {
        "AAA": 1,
        "DDD": 1,
        "CCC": 3,
        "BBB": 4,
    }

    # A player no longer on a roster still counts against the defense he faced.
    assert by_key[("AAA", "WR")]["fpts_allowed_ppr"] == 13.0
    assert by_key[("AAA", "WR")]["rank_ppr"] == 3
    assert by_key[("BBB", "WR")]["rank_ppr"] == 4
    # Half PPR flips AAA and BBB (11.5 vs 11.0 allowed).
    assert by_key[("AAA", "WR")]["rank_half"] == 4
    assert by_key[("BBB", "WR")]["rank_half"] == 3
    assert by_key[("BBB", "K")]["fpts_allowed_std"] == 10.0


def test_match_sleeper_uses_gsis_then_name_team_position():
    specs = [
        {"external_id": "T-A2", "name": "Andy Ace", "team_abbr": "AAA", "position": "WR",
         "sleeper_id": None},
        {"external_id": "T-B1", "name": "Ben Back Jr.", "team_abbr": "BBB", "position": "RB",
         "sleeper_id": None},
        {"external_id": "T-C1", "name": "Practice Pete", "team_abbr": "CCC", "position": "QB",
         "sleeper_id": None},
        {"external_id": "T-B2", "name": "Injured Ivan", "team_abbr": "BBB", "position": "WR",
         "sleeper_id": "s-b2"},
    ]
    unmatched = match_sleeper(specs, fx.SLEEPER_PLAYERS)
    assert unmatched == 1
    assert [s["sleeper_id"] for s in specs] == ["s-a2", "s-b1", None, "s-b2"]
    assert specs[0]["injury_status"] == "Questionable"
    assert specs[1]["injury_status"] == "Out"
    assert specs[3]["injury_status"] == "IR"
    assert "injury_status" not in specs[2]


def test_match_sleeper_maps_rams_abbreviation():
    specs = [{"external_id": "X", "name": "Ram Guy", "team_abbr": "LA", "position": "WR",
              "sleeper_id": None}]
    sleeper = {"99": {"full_name": "Ram Guy", "team": "LAR", "position": "WR"}}
    assert match_sleeper(specs, sleeper) == 0
    assert specs[0]["sleeper_id"] == "99"


def test_sync_builds_current_season_model(db_session):
    stale = Player(id=uuid.uuid4(), external_id=f"T-STALE-{uuid.uuid4().hex[:6]}",
                   name="Stale Player", position="WR", is_active=True)
    db_session.add(stale)
    db_session.commit()

    counts = _sync(db_session)

    assert counts.teams == 4
    assert counts.games == 5
    assert counts.active_players == 10
    assert counts.dst_players == 4
    assert counts.weekly_logs == 14
    assert counts.season_stats == 11
    assert counts.defense_rows == 20
    assert counts.sleeper_unmatched == 1

    db_session.refresh(stale)
    assert stale.is_active is False

    assert _player(db_session, "T-A5") is None  # linebacker never imported
    andy = _player(db_session, "T-A2")
    assert (andy.sleeper_id, andy.injury_status) == ("s-a2", "Questionable")
    assert _player(db_session, "T-A1").espn_id == "1"

    dst = _player(db_session, "DST_AAA")
    assert (dst.position, dst.sleeper_id, dst.name) == ("DST", "AAA", "Alpha Ants D/ST")

    teams = {t.abbreviation: t for t in db_session.scalars(
        select(Team).where(Team.abbreviation.in_([*fx.TEAMS, "OLD"]))
    )}
    assert teams["AAA"].bye_week == 3
    assert teams["OLD"].bye_week is None
    assert _player(db_session, "DST_OLD") is None

    kicker_log = db_session.scalar(
        select(PlayerGameLog).where(PlayerGameLog.player_id == _player(db_session, "T-A3").id)
    )
    assert kicker_log.stats["fpts_ppr"] == 10.0
    assert "fg_made_list" not in kicker_log.stats
    assert "pacr" not in kicker_log.stats

    wr_log = db_session.scalar(select(PlayerGameLog).where(PlayerGameLog.player_id == andy.id))
    assert (wr_log.season, wr_log.week, wr_log.home_away) == (fx.SEASON, 1, "A")
    assert (wr_log.stats["fpts_std"], wr_log.stats["fpts_half"], wr_log.stats["fpts_ppr"]) == (
        8.0,
        11.0,
        14.0,
    )

    dst_logs = {
        log.week: log
        for log in db_session.scalars(
            select(PlayerGameLog).where(
                PlayerGameLog.player_id == dst.id, PlayerGameLog.season == fx.SEASON
            )
        )
    }
    # 2 sacks each week; 20 points allowed (+1) then 35 allowed (-4).
    assert dst_logs[1].stats["points_allowed"] == 20
    assert dst_logs[1].stats["fpts_std"] == 3.0
    assert dst_logs[2].stats["fpts_std"] == -2.0
    dst_season = db_session.scalar(
        select(PlayerSeasonStat).where(
            PlayerSeasonStat.player_id == dst.id, PlayerSeasonStat.season == fx.SEASON
        )
    )
    assert dst_season.games_played == 2
    assert dst_season.stats["fpts_std"] == 1.0


def test_sync_is_idempotent(db_session):
    first = _sync(db_session)
    fixture_ids = [p.id for p in db_session.scalars(
        select(Player).where(Player.external_id.like("T-%") | Player.external_id.like("DST_%"))
    )]

    def log_count() -> int:
        return db_session.scalar(
            select(func.count())
            .select_from(PlayerGameLog)
            .where(PlayerGameLog.player_id.in_(fixture_ids))
        )

    logs_before = log_count()
    second = _sync(db_session)

    assert second.as_dict() == first.as_dict()
    assert log_count() == logs_before
    assert db_session.scalar(
        select(func.count())
        .select_from(DefenseVsPosition)
        .where(DefenseVsPosition.season == fx.SEASON)
    ) == 20


def test_sync_fails_loudly_when_a_column_is_missing(db_session):
    class MissingColumnSource(fx.FakeSource):
        def rosters(self, seasons):
            return fx.rosters().drop("gsis_id")

    with pytest.raises(RuntimeError, match=r"load_rosters is missing columns \['gsis_id'\]"):
        _sync(db_session, source=MissingColumnSource())


def test_kicker_season_points_from_totals(db_session):
    _sync(db_session)
    kicker = _player(db_session, "T-A3")
    row = db_session.scalar(
        select(PlayerSeasonStat).where(PlayerSeasonStat.player_id == kicker.id)
    )
    assert row.stats["fpts_std"] == row.stats["fpts_ppr"] == 10.0


def test_season_totals_fixture_matches_weekly():
    totals = fx.season_totals().filter(pl.col("player_id") == "T-A1")
    assert totals.filter(pl.col("season") == fx.SEASON)["games"].item() == 2
