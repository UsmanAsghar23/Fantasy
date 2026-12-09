"""Blocking scheduler for the docker `sync` service.

Runs the NFL sync daily at 6:00 AM ET (nflverse updates overnight; daily runs also pick up the
NFL's Monday-Wednesday stat corrections) and once at startup if the current season has no logs.

Usage (from apps/api):
  python -m scripts.scheduler
"""

import logging
import signal
from datetime import datetime

from apscheduler.events import EVENT_JOB_ERROR, EVENT_JOB_EXECUTED, JobExecutionEvent
from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.player_game_log import PlayerGameLog
from app.services.connections_service import sync_all_connections
from app.services.season import get_nfl_state
from app.services.sync.nfl_sync import sync_nfl

TIMEZONE = "America/New_York"
DAILY_TRIGGER = CronTrigger(hour=6, minute=0, timezone=TIMEZONE)
JOB_ID = "nfl_sync"

logger = logging.getLogger("scheduler")


def run_sync() -> None:
    """Run one sync; failures are logged, never raised, so the scheduler keeps going."""
    logger.info("Sync started")
    db = SessionLocal()
    try:
        counts = sync_nfl(db)
        logger.info("Sync finished: %s", counts.as_dict())
        refreshed = sync_all_connections(db)
        logger.info("Refreshed %d fantasy connection(s)", refreshed)
    except Exception:
        db.rollback()
        logger.exception("Sync failed; will try again at the next scheduled run")
    finally:
        db.close()


def needs_initial_sync(db: Session, season: int) -> bool:
    return not db.scalar(select(exists().where(PlayerGameLog.season == season)))


def _startup_sync_needed() -> bool:
    season = get_nfl_state().season
    db = SessionLocal()
    try:
        needed = needs_initial_sync(db, season)
    except Exception:
        logger.exception("Could not check for %d data; skipping startup sync", season)
        return False
    finally:
        db.close()
    logger.info(
        "Season %d logs %s", season, "missing; running startup sync" if needed else "present"
    )
    return needed


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    scheduler = BlockingScheduler(timezone=TIMEZONE)
    scheduler.add_job(
        run_sync,
        DAILY_TRIGGER,
        id=JOB_ID,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=60 * 60,
    )

    def log_next_run(event: JobExecutionEvent | None = None) -> None:
        job = scheduler.get_job(JOB_ID)
        # Jobs only get next_run_time once the scheduler has started.
        next_run = getattr(job, "next_run_time", None)
        if next_run is None:
            next_run = DAILY_TRIGGER.get_next_fire_time(None, datetime.now(DAILY_TRIGGER.timezone))
        logger.info("Next scheduled sync: %s", next_run.isoformat())

    scheduler.add_listener(log_next_run, EVENT_JOB_EXECUTED | EVENT_JOB_ERROR)
    signal.signal(signal.SIGTERM, lambda *_: scheduler.shutdown(wait=False))

    if _startup_sync_needed():
        run_sync()
    log_next_run()
    scheduler.start()


if __name__ == "__main__":
    main()
