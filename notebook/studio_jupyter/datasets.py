"""Read-only manifest of project-owned immutable Parquet versions."""

from sqlalchemy import text
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, insert_record, session
from studio.records import records, require
from studio.retention import lease


def manifest(project_id, lease_owner=None):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        project = require(db, project_id, 'project')
        key = project.data.get('storageKey')
        root = DATA_DIR / 'projects' / key / 'datasets' if key else None
        if root and root.resolve() != root.absolute():
            raise ValueError('Dataset directories must not contain symlinks')
        result = []
        for dataset in records(db, 'project-dataset', project_id):
            versions = dataset_versions(db, dataset, root)
            result.append(
                {'id': dataset.id, 'name': dataset.data['name'], 'versions': versions}
            )
        versions = [version['id'] for item in result for version in item['versions']]
        protection = lease(db, versions)
        if lease_owner:
            existing = db.get(Record, lease_owner)
            if existing:
                db.delete(existing)
                db.flush()
            db.delete(db.get(Record, protection['id']))
            insert_record(
                db,
                Record(
                    id=lease_owner,
                    kind='snapshot-lease',
                    data={**protection, 'id': lease_owner},
                ),
            )
        return result, root


def dataset_versions(db, dataset, root):
    versions = []
    for version in records(db, 'dataset'):
        data = version.data
        if (
            data.get('projectDatasetId') != dataset.id
            or data.get('projectId') != dataset.parent_id
        ):
            continue
        path = dataset_path(data)
        if (
            root is None
            or not path.is_relative_to(root.resolve())
            or not path.is_file()
            or path.is_symlink()
        ):
            continue
        versions.append(
            {
                'id': version.id,
                'path': str(path.relative_to(root)),
                'rows': data['rows'],
                'columns': data['columns'],
                'bytes': path.stat().st_size,
                'createdAt': data['createdAt'],
            }
        )

    return versions
