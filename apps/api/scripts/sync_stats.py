"""CLI to sync NFL data (current + last season) into PostgreSQL.

Usage (from apps/api with venv active):
  python -m scripts.sync_stats
  python -m scripts.sync_stats --connections   # also refresh every connected league roster
  python -m scripts.sync_stats --season 2025   # debugging override
"""

import argparse
import logging
import sys

from app.db.session import SessionLocal
from app.services.connections_service import sync_all_connections
from app.services.sync.nfl_sync import sync_nfl


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync NFL players and stats into the database")
    parser.add_argument(
        "--season",
        type=int,
        default=None,
        help="Override the current season (debugging only; default comes from Sleeper)",
    )
    parser.add_argument(
        "--connections",
        action="store_true",
        help="After the NFL sync, refresh every connected Sleeper/ESPN league roster",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    db = SessionLocal()
    try:
        counts = sync_nfl(db, season=args.season)
        print(f"Synced NFL seasons {counts.season} and {counts.season - 1}:")
        for key, value in counts.as_dict().items():
            if key != "season":
                print(f"  {key}={value}")
        if args.connections:
            print(f"Refreshed {sync_all_connections(db)} fantasy connection(s)")
        print("Done.")
    except Exception as exc:
        db.rollback()
        print(f"Sync failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
    finally:
        db.close()


if __name__ == "__main__":
    main()
