"""Current-season model: player ids/flags, team bye week, week-based logs, games, defense vs position

Revision ID: 005
Revises: 004
Create Date: 2026-12-08

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "005"
down_revision: Union[str, Sequence[str], None] = "004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("players", sa.Column("sleeper_id", sa.String(length=32), nullable=True))
    op.add_column("players", sa.Column("espn_id", sa.String(length=32), nullable=True))
    op.add_column("players", sa.Column("yahoo_id", sa.String(length=32), nullable=True))
    op.add_column("players", sa.Column("headshot_url", sa.String(length=500), nullable=True))
    op.add_column("players", sa.Column("injury_status", sa.String(length=50), nullable=True))
    op.add_column(
        "players",
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.create_index("ix_players_sleeper_id", "players", ["sleeper_id"], unique=True)
    op.create_index("ix_players_espn_id", "players", ["espn_id"], unique=True)
    op.create_index("ix_players_is_active", "players", ["is_active"])

    op.add_column("teams", sa.Column("bye_week", sa.Integer(), nullable=True))

    # Date-based logs are replaced by week-based logs; the next sync refills them.
    op.execute(sa.text("DELETE FROM player_game_logs"))
    op.drop_index("ix_player_game_logs_player_id_game_date", table_name="player_game_logs")
    op.drop_index("ix_player_game_logs_game_date", table_name="player_game_logs")
    op.drop_column("player_game_logs", "game_date")
    op.add_column("player_game_logs", sa.Column("season", sa.Integer(), nullable=False))
    op.add_column("player_game_logs", sa.Column("week", sa.Integer(), nullable=False))
    op.add_column(
        "player_game_logs",
        sa.Column("season_type", sa.String(length=10), server_default="REG", nullable=False),
    )
    op.add_column("player_game_logs", sa.Column("game_id", sa.String(length=32), nullable=True))
    op.add_column("player_game_logs", sa.Column("home_away", sa.String(length=1), nullable=True))
    op.create_unique_constraint(
        "uq_player_game_logs_player_season_week",
        "player_game_logs",
        ["player_id", "season", "week"],
    )
    op.create_index("ix_player_game_logs_season_week", "player_game_logs", ["season", "week"])

    op.create_table(
        "games",
        sa.Column("game_id", sa.String(length=32), nullable=False),
        sa.Column("season", sa.Integer(), nullable=False),
        sa.Column("week", sa.Integer(), nullable=False),
        sa.Column("season_type", sa.String(length=10), nullable=False),
        sa.Column("home_team", sa.String(length=10), nullable=False),
        sa.Column("away_team", sa.String(length=10), nullable=False),
        sa.Column("kickoff", sa.DateTime(timezone=True), nullable=True),
        sa.Column("home_score", sa.Integer(), nullable=True),
        sa.Column("away_score", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("game_id"),
    )
    op.create_index("ix_games_season_week", "games", ["season", "week"])

    op.create_table(
        "defense_vs_position",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("season", sa.Integer(), nullable=False),
        sa.Column("team", sa.String(length=10), nullable=False),
        sa.Column("position", sa.String(length=5), nullable=False),
        sa.Column("games", sa.Integer(), nullable=False),
        sa.Column("fpts_allowed_ppr", sa.Float(), nullable=False),
        sa.Column("fpts_allowed_half", sa.Float(), nullable=False),
        sa.Column("fpts_allowed_std", sa.Float(), nullable=False),
        sa.Column("rank_ppr", sa.Integer(), nullable=False),
        sa.Column("rank_half", sa.Integer(), nullable=False),
        sa.Column("rank_std", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "season", "team", "position", name="uq_defense_vs_position_season_team_position"
        ),
    )


def downgrade() -> None:
    op.drop_table("defense_vs_position")
    op.drop_index("ix_games_season_week", table_name="games")
    op.drop_table("games")

    op.execute(sa.text("DELETE FROM player_game_logs"))
    op.drop_index("ix_player_game_logs_season_week", table_name="player_game_logs")
    op.drop_constraint(
        "uq_player_game_logs_player_season_week", "player_game_logs", type_="unique"
    )
    for column in ("home_away", "game_id", "season_type", "week", "season"):
        op.drop_column("player_game_logs", column)
    op.add_column("player_game_logs", sa.Column("game_date", sa.Date(), nullable=False))
    op.create_index(
        "ix_player_game_logs_game_date", "player_game_logs", ["game_date"], unique=False
    )
    op.create_index(
        "ix_player_game_logs_player_id_game_date",
        "player_game_logs",
        ["player_id", "game_date"],
        unique=False,
    )

    op.drop_column("teams", "bye_week")

    op.drop_index("ix_players_is_active", table_name="players")
    op.drop_index("ix_players_espn_id", table_name="players")
    op.drop_index("ix_players_sleeper_id", table_name="players")
    for column in ("is_active", "injury_status", "headshot_url", "yahoo_id", "espn_id", "sleeper_id"):
        op.drop_column("players", column)
