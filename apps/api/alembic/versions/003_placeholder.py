"""placeholder for a reverted revision already recorded in deployed databases

Revision ID: 003
Revises: 002
Create Date: 2026-11-15

"""

from typing import Sequence, Union

revision: str = "003"
down_revision: Union[str, Sequence[str], None] = "002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
