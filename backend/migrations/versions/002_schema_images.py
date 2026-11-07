"""Retire Schema EDA; retain geometry and queue post-commit file cleanup."""

from copy import deepcopy
from datetime import datetime, timezone

import sqlalchemy as sa
from alembic import op

revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None
EDA_KINDS = (
    'notebook-chart',
    'notebook-run',
    'notebook-query',
    'notebook-preview',
    'notebook-schemas',
)


def clean_definition(definition):
    result = deepcopy(definition)
    removed = {
        shape['id']: shape for shape in result['shapes'] if shape['kind'] == 'chart'
    }
    result['shapes'] = [
        shape for shape in result['shapes'] if shape['id'] not in removed
    ]
    for shape in result['shapes']:
        shape.pop('snapshotId', None)
    for edge in result['connections']:
        for part in ('start', 'end'):
            endpoint = edge[part]
            shape = removed.get(endpoint.get('shapeId'))
            if shape:
                port = endpoint['port']
                edge[part] = {
                    'x': shape['x']
                    + shape['width'] * ({'left': 0, 'right': 1}.get(port, 0.5)),
                    'y': shape['y']
                    + shape['height'] * ({'top': 0, 'bottom': 1}.get(port, 0.5)),
                }
    result['version'] = 3
    return result


def upgrade():
    records = sa.table(
        'records',
        sa.column('id', sa.String),
        sa.column('kind', sa.String),
        sa.column('parent_id', sa.String),
        sa.column('data', sa.JSON),
    )
    db = op.get_bind()
    for identifier, data in db.execute(
        sa.select(records.c.id, records.c.data).where(records.c.kind == 'diagram')
    ):
        definition = clean_definition(data['definition'])
        db.execute(
            records.update()
            .where(records.c.id == identifier)
            .values(
                data={
                    **data,
                    'definition': definition,
                    'revision': data['revision'] + 1,
                    'updatedAt': datetime.now(timezone.utc).isoformat(),
                }
            )
        )
    retired_ids = list(
        db.scalars(sa.select(records.c.id).where(records.c.kind.in_(EDA_KINDS)))
    )
    db.execute(records.delete().where(records.c.kind.in_(EDA_KINDS)))
    db.execute(
        records.insert().values(
            id='schema-eda-cleanup',
            kind='storage-cleanup',
            data={'jobIds': retired_ids},
        )
    )


def downgrade():
    raise RuntimeError(
        'Removed Schema EDA content requires restoring a pre-migration backup'
    )
