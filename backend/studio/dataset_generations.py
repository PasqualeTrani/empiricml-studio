"""Read manifests across immutable partition generations in generation order."""

from copy import deepcopy


def legacy_partition(db, data):
    from studio.dataset_paths import dataset_path
    from studio.records import require

    version = require(db, data['currentVersionId'], 'dataset')
    return {
        'versionId': version.id,
        'path': str(dataset_path(version.data)),
        'logicalPath': 'data.parquet',
        'createdAt': version.data['createdAt'],
        'updatedAt': version.data['updatedAt'],
        'sizeBytes': dataset_path(version.data).stat().st_size,
        'rows': version.data['rows'],
    }


def current_partitions(db, data):
    current = deepcopy(data.get('partitions', []))
    # An empty current generation must not archive the previous generation again.
    if current or data.get('archivedGenerations') or not data.get('currentVersionId'):
        return current
    return [legacy_partition(db, data)]


def partitions(data):
    result = []
    for generation in data.get('archivedGenerations', []):
        for partition in generation['partitions']:
            result.append(
                {
                    **deepcopy(partition),
                    'generationId': generation['id'],
                    'logicalPath': f'previous/{generation["id"]}/{partition["logicalPath"]}',
                }
            )
    return [*result, *data.get('partitions', [])]


def logical_name(db, data):
    from studio.db import Record

    identifier = data.get('projectDatasetId')
    record = db.get(Record, identifier) if identifier else None
    return record.data['name'] if record else data['name']
