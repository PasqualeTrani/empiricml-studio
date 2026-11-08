"""Add safe dataset defaults without activating schedules or removing history."""

import sqlalchemy as sa
from alembic import op

revision = '003'
down_revision = '002'
branch_labels = None
depends_on = None


def upgrade():
    records = sa.table(
        'records',
        sa.column('id', sa.String),
        sa.column('kind', sa.String),
        sa.column('data', sa.JSON),
    )
    db = op.get_bind()
    for identifier, kind, data in db.execute(
        sa.select(records).where(records.c.kind.in_(['project-dataset', 'dataset']))
    ):
        values = {**data}
        if kind == 'project-dataset':
            values.setdefault('versioningEnabled', True)
        else:
            # Older provenance may omit ancestors; never infer that missing means unused.
            values.setdefault('legacyRetention', True)
        db.execute(
            records.update().where(records.c.id == identifier).values(data=values)
        )


def downgrade():
    pass
