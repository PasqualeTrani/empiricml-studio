"""Durable owners that retain snapshots, independently of recursive provenance."""

from studio.records import records


def persistent_roots(db, excluded):
    for version in records(db, 'dataset'):
        if version.id not in excluded and version.data.get('legacyRetention'):
            yield version.id, 'Incomplete historical provenance'
    yield from dataset_roots(db, excluded)
    for lab in records(db, 'laboratory'):
        if lab.id not in excluded:
            for key in ['datasetId', 'testDatasetId']:
                yield lab.data.get(key), 'Laboratory: ' + lab.data['name']


def dataset_roots(db, excluded):
    for dataset in records(db, 'project-dataset'):
        if dataset.id in excluded:
            continue
        yield dataset.data.get('currentVersionId'), 'Current version'
        if dataset.data.get('versioningEnabled', True):
            for version in records(db, 'dataset', dataset.id):
                yield version.id, 'Dataset history: ' + dataset.data['name']


def retained_job(record):
    if record.kind == 'execution-cycle':
        return record.data['purpose'] != 'refresh' or record.data['status'] in {
            'queued',
            'running',
        }
    if record.kind in {'etl-run', 'etl-preview'}:
        return record.data['status'] in {'queued', 'running'}
    return True
