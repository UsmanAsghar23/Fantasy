"""Add indexed fpts_ppr column on player_season_stats

Revision ID: 009
Revises: 008
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "009"
down_revision: Union[str, Sequence[str], None] = "008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "player_season_stats",
        sa.Column("fpts_ppr", sa.Float(), nullable=True),
    )
    op.execute(
        """
        UPDATE player_season_stats
        SET fpts_ppr = CASE
            WHEN stats ? 'fpts_ppr'
                 AND (stats->>'fpts_ppr') ~ '^-?[0-9]+(\\.[0-9]+)?$'
            THEN (stats->>'fpts_ppr')::float
            ELSE NULL
        END
        """
    )
    op.execute(
        """
        CREATE INDEX ix_player_season_stats_season_fpts_ppr
        ON player_season_stats (season, fpts_ppr DESC NULLS LAST)
        """
    )


def downgrade() -> None:
    op.drop_index(
        "ix_player_season_stats_season_fpts_ppr",
        table_name="player_season_stats",
    )
    op.drop_column("player_season_stats", "fpts_ppr")
