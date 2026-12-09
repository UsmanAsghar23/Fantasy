"""NFL only: delete NBA data, drop sports table and sport_id columns

Revision ID: 004
Revises: 003
Create Date: 2026-12-08

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "004"
down_revision: Union[str, Sequence[str], None] = "003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NFL_SPORT_ID = 1
NBA_SPORT_ID = 2


def upgrade() -> None:
    # Cascades to player_season_stats, player_game_logs, and user_watchlists.
    op.execute(sa.text(f"DELETE FROM players WHERE sport_id = {NBA_SPORT_ID}"))
    op.execute(sa.text(f"DELETE FROM teams WHERE sport_id = {NBA_SPORT_ID}"))

    op.drop_constraint("uq_players_sport_external_id", "players", type_="unique")
    op.drop_constraint("uq_teams_sport_external_id", "teams", type_="unique")
    op.drop_index("ix_players_sport_id_name", table_name="players")
    op.drop_index("ix_players_sport_id", table_name="players")
    op.drop_index("ix_teams_sport_id", table_name="teams")

    op.drop_column("players", "sport_id")
    op.drop_column("teams", "sport_id")
    op.drop_table("sports")

    op.create_unique_constraint("uq_players_external_id", "players", ["external_id"])
    op.create_unique_constraint("uq_teams_external_id", "teams", ["external_id"])
    op.create_index("ix_players_name", "players", ["name"])


def downgrade() -> None:
    op.create_table(
        "sports",
        sa.Column("id", sa.SmallInteger(), nullable=False),
        sa.Column("code", sa.String(length=10), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.execute(
        sa.text(
            "INSERT INTO sports (id, code, name) VALUES "
            f"({NFL_SPORT_ID}, 'nfl', 'NFL'), ({NBA_SPORT_ID}, 'nba', 'NBA')"
        )
    )

    op.drop_index("ix_players_name", table_name="players")
    op.drop_constraint("uq_teams_external_id", "teams", type_="unique")
    op.drop_constraint("uq_players_external_id", "players", type_="unique")

    for table in ("teams", "players"):
        op.add_column(table, sa.Column("sport_id", sa.SmallInteger(), nullable=True))
        op.execute(sa.text(f"UPDATE {table} SET sport_id = {NFL_SPORT_ID}"))
        op.alter_column(table, "sport_id", nullable=False)
        op.create_foreign_key(
            f"{table}_sport_id_fkey",
            table,
            "sports",
            ["sport_id"],
            ["id"],
            ondelete="CASCADE",
        )
        op.create_index(f"ix_{table}_sport_id", table, ["sport_id"])

    op.create_index("ix_players_sport_id_name", "players", ["sport_id", "name"])
    op.create_unique_constraint(
        "uq_teams_sport_external_id", "teams", ["sport_id", "external_id"]
    )
    op.create_unique_constraint(
        "uq_players_sport_external_id", "players", ["sport_id", "external_id"]
    )
