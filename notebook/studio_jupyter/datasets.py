"""Read-only manifest of project-owned immutable Parquet versions."""

from studio.dataset_generations import partitions as all_partitions
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, insert_record, session
from studio.records import records, require


def manifest(project_id):
    with session() as db:
        from sqlalchemy import text

        db.execute(text('BEGIN IMMEDIATE'))
        project = require(db, project_id, 'project')
        key = project.data.get('storageKey')
        root = DATA_DIR / 'projects' / key / '.dataset-snapshots' if key else None
        if root and root.resolve() != root.absolute():
            raise ValueError('Dataset directories must not contain symlinks')
        result = []
        for dataset in records(db, 'project-dataset', project_id):
            versions = dataset_versions(db, dataset, root)
            selections = {'latest': dataset.data.get('currentVersionId')}
            error = None
            partitions = all_partitions(dataset.data)
            if partitions:
                selected = [
                    require(db, p['versionId'], 'dataset').data for p in partitions
                ]
                incompatible = [
                    p['logicalPath']
                    for p, v in zip(partitions, selected)
                    if v['columns'] != selected[0]['columns']
                ]
                if incompatible:
                    error = 'Incompatible partition schemas: ' + ', '.join(
                        [partitions[0]['logicalPath'], *incompatible]
                    )
                else:
                    from hashlib import sha256

                    identifier = (
                        'notebook-'
                        + sha256(
                            ':'.join(v['id'] for v in selected).encode()
                        ).hexdigest()
                    )
                    selections['all'] = identifier
                    if not db.get(Record, identifier):
                        insert_record(
                            db,
                            Record(
                                id=identifier,
                                kind='notebook-dataset-snapshot',
                                parent_id=dataset.id,
                                data={
                                    'paths': [
                                        str(dataset_path(v).relative_to(root))
                                        for v in selected
                                    ],
                                    'files': partitions,
                                    'rows': sum(v['rows'] for v in selected),
                                    'columns': selected[0]['columns'],
                                },
                            ),
                        )
                        db.flush()
            versions.extend(
                r.data for r in records(db, 'notebook-dataset-snapshot', dataset.id)
            )
            result.append(
                {
                    'id': dataset.id,
                    'name': dataset.data['name'],
                    'currentVersionId': dataset.data.get('currentVersionId'),
                    'versions': versions,
                    'selections': selections,
                    'selectionError': error,
                }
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
