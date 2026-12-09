"""CLI to sync NFL stats into PostgreSQL.

Usage (from apps/api with venv active):
  python -m scripts.sync_stats
  python -m scripts.sync_stats --season 2025
"""

import argparse
import sys
from datetime import date

from app.db.session import SessionLocal
from app.services.sync.nfl_sync import sync_nfl


def _default_season(today: date | None = None) -> int:
    today = today or date.today()
    return today.year if today.month >= 9 else today.year - 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync NFL player/team stats into the database")
    parser.add_argument(
        "--season",
        type=int,
        default=None,
        help="Season year override (default: current NFL season)",
    )
    args = parser.parse_args()
    season = args.season or _default_season()

    db = SessionLocal()
    try:
        print(f"Syncing NFL season {season}...")
        counts = sync_nfl(db, season)
        print(f"  teams={counts['teams']} players={counts['players']}")
        print("Done.")
    except Exception as exc:
        db.rollback()
        print(f"Sync failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
    finally:
        db.close()


if __name__ == "__main__":
    main()
