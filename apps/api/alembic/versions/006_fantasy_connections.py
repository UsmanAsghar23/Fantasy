"""Fantasy connections and rosters; rename user_watchlists to user_targets

Revision ID: 006
Revises: 005
Create Date: 2026-12-08

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "006"
down_revision: Union[str, Sequence[str], None] = "005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_RENAMED_CONSTRAINTS = [
    ("user_watchlists_pkey", "user_targets_pkey"),
    ("uq_user_watchlists_user_player", "uq_user_targets_user_player"),
    ("user_watchlists_player_id_fkey", "user_targets_player_id_fkey"),
    ("user_watchlists_user_id_fkey", "user_targets_user_id_fkey"),
]
_RENAMED_INDEXES = [
    ("ix_user_watchlists_player_id", "ix_user_targets_player_id"),
    ("ix_user_watchlists_user_id", "ix_user_targets_user_id"),
]


def _rename_targets(table: str, *, forward: bool) -> None:
    for old, new in _RENAMED_CONSTRAINTS:
        src, dst = (old, new) if forward else (new, old)
        op.execute(f"ALTER TABLE {table} RENAME CONSTRAINT {src} TO {dst}")
    for old, new in _RENAMED_INDEXES:
        src, dst = (old, new) if forward else (new, old)
        op.execute(f"ALTER INDEX {src} RENAME TO {dst}")


def upgrade() -> None:
    op.create_table(
        "fantasy_connections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("platform", sa.String(length=16), nullable=False),
        sa.Column("platform_user_id", sa.String(length=64), nullable=True),
        sa.Column("platform_username", sa.String(length=255), nullable=True),
        sa.Column("league_id", sa.String(length=64), nullable=False),
        sa.Column("league_name", sa.String(length=255), nullable=True),
        sa.Column("season", sa.Integer(), nullable=False),
        sa.Column("team_external_id", sa.String(length=64), nullable=True),
        sa.Column("team_name", sa.String(length=255), nullable=True),
        sa.Column("scoring_preset", sa.String(length=8), server_default="ppr", nullable=False),
        sa.Column(
            "roster_positions",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("is_active_league", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("espn_s2_encrypted", sa.Text(), nullable=True),
        sa.Column("swid_encrypted", sa.Text(), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "platform IN ('sleeper', 'espn')", name="ck_fantasy_connections_platform"
        ),
        sa.CheckConstraint(
            "scoring_preset IN ('ppr', 'half', 'std')", name="ck_fantasy_connections_scoring"
        ),
        sa.UniqueConstraint(
            "user_id", "platform", "league_id", "season", name="uq_fantasy_connections_league"
        ),
    )
    op.create_index("ix_fantasy_connections_user_id", "fantasy_connections", ["user_id"])

    op.create_table(
        "roster_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "connection_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("fantasy_connections.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "player_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("players.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("slot", sa.String(length=8), nullable=False),
        sa.Column("lineup_slot", sa.String(length=16), nullable=True),
        sa.CheckConstraint(
            "slot IN ('starter', 'bench', 'ir', 'taxi')", name="ck_roster_entries_slot"
        ),
        sa.UniqueConstraint(
            "connection_id", "player_id", name="uq_roster_entries_connection_player"
        ),
    )
    op.create_index("ix_roster_entries_connection_id", "roster_entries", ["connection_id"])

    op.rename_table("user_watchlists", "user_targets")
    _rename_targets("user_targets", forward=True)


def downgrade() -> None:
    _rename_targets("user_targets", forward=False)
    op.rename_table("user_targets", "user_watchlists")

    op.drop_index("ix_roster_entries_connection_id", table_name="roster_entries")
    op.drop_table("roster_entries")
    op.drop_index("ix_fantasy_connections_user_id", table_name="fantasy_connections")
    op.drop_table("fantasy_connections")
