"""placeholder for a reverted revision already recorded in deployed databases

Revision ID: 002
Revises: 001
Create Date: 2026-11-15

"""

from typing import Sequence, Union

revision: str = "002"
down_revision: Union[str, Sequence[str], None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
