from alembic.config import Config
from sqlalchemy import text

from alembic import command
from tests.conftest import TEST_DATABASE_URL


def _alembic_config() -> Config:
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)
    return cfg


def test_nfl_only_migration_removes_nba_and_round_trips(engine):
    cfg = _alembic_config()
    command.downgrade(cfg, "003")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO teams (id, sport_id, external_id, name, abbreviation) VALUES "
                    "(gen_random_uuid(), 2, 'mig-nba-team', 'Lakers', 'LAL'), "
                    "(gen_random_uuid(), 1, 'mig-nfl-team', 'Chiefs', 'KC')"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO players (id, sport_id, external_id, name) VALUES "
                    "(gen_random_uuid(), 2, 'mig-nba-player', 'NBA Player'), "
                    "(gen_random_uuid(), 1, 'mig-nfl-player', 'NFL Player')"
                )
            )

        command.upgrade(cfg, "head")
        with engine.connect() as conn:
            players = conn.execute(
                text("SELECT external_id FROM players WHERE external_id LIKE 'mig-%'")
            ).scalars().all()
            teams = conn.execute(
                text("SELECT external_id FROM teams WHERE external_id LIKE 'mig-%'")
            ).scalars().all()
            sports_table = conn.execute(text("SELECT to_regclass('sports')")).scalar()
        assert players == ["mig-nfl-player"]
        assert teams == ["mig-nfl-team"]
        assert sports_table is None

        command.downgrade(cfg, "003")
        with engine.connect() as conn:
            sport_ids = conn.execute(
                text("SELECT DISTINCT sport_id FROM players WHERE external_id LIKE 'mig-%'")
            ).scalars().all()
        assert sport_ids == [1]
    finally:
        command.upgrade(cfg, "head")
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM players WHERE external_id LIKE 'mig-%'"))
            conn.execute(text("DELETE FROM teams WHERE external_id LIKE 'mig-%'"))
