import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from app.models.player import Player
from app.models.player_game_log import PlayerGameLog
from scripts import scheduler


def test_run_sync_logs_failures_instead_of_raising(monkeypatch, caplog):
    def boom(db):
        raise RuntimeError("nflverse is down")

    monkeypatch.setattr(scheduler, "sync_nfl", boom)
    # alembic's fileConfig (run by the migrations fixture) disables loggers that already exist.
    monkeypatch.setattr(scheduler.logger, "disabled", False)
    scheduler.run_sync()
    assert "Sync failed" in caplog.text
    assert "nflverse is down" in caplog.text


def test_needs_initial_sync(db_session):
    season = 2045
    assert scheduler.needs_initial_sync(db_session, season) is True

    player = Player(id=uuid.uuid4(), external_id=f"sched-{uuid.uuid4().hex[:8]}", name="Sched")
    db_session.add(player)
    db_session.flush()
    db_session.add(PlayerGameLog(id=uuid.uuid4(), player_id=player.id, season=season, week=1,
                                 stats={}))
    db_session.flush()
    assert scheduler.needs_initial_sync(db_session, season) is False


def test_daily_trigger_is_6am_eastern():
    now = datetime(2026, 12, 8, 21, 0, tzinfo=ZoneInfo("America/New_York"))
    next_run = scheduler.DAILY_TRIGGER.get_next_fire_time(None, now)
    assert next_run.isoformat() == "2026-12-09T06:00:00-05:00"
