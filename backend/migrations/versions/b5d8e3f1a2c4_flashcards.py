"""flashcards

Revision ID: b5d8e3f1a2c4
Revises: a9c4e2f7d1b3
Create Date: 2026-12-07 22:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'b5d8e3f1a2c4'
down_revision: Union[str, Sequence[str], None] = 'a9c4e2f7d1b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'flashcards',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('board_id', sa.Uuid(), sa.ForeignKey('boards.id', ondelete='CASCADE'), nullable=False, index=True),
        sa.Column('block_id', sa.String(40), nullable=False),
        sa.Column('item', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('front', sa.Text(), nullable=False),
        sa.Column('back', sa.Text(), nullable=False),
        sa.Column('topic', sa.String(200), nullable=False, server_default=''),
        sa.Column('state', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('due', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False, index=True),
        sa.UniqueConstraint('board_id', 'block_id', 'item', name='uq_flashcard_item'),
    )


def downgrade() -> None:
    op.drop_table('flashcards')
