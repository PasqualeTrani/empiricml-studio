"""Create the empty persistent workspace and work queue."""

import sqlalchemy as sa
from alembic import op

revision = '001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'records',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('parent_id', sa.String(), nullable=True),
        sa.Column('data', sa.JSON(), nullable=False),
    )
    op.create_index('ix_records_kind', 'records', ['kind'])
    op.create_index('ix_records_parent_id', 'records', ['parent_id'])


def downgrade():
    op.drop_table('records')
