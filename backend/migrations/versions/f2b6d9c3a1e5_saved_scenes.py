"""saved scenes

Revision ID: f2b6d9c3a1e5
Revises: e8a4c1d7b9f2
Create Date: 2026-12-07 19:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'f2b6d9c3a1e5'
down_revision: Union[str, Sequence[str], None] = 'e8a4c1d7b9f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'saved_scenes',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('kit', sa.String(40), nullable=False, server_default=''),
        sa.Column('digest', sa.String(64), nullable=False, unique=True),
        sa.Column('scene', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('saved_scenes')
