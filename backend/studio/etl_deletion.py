"""Dependency checks across project resources, including queued snapshots."""

import shutil

from fastapi import HTTPException
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR
from studio.records import records


def protect_etl_dependencies(db, children):
    deleting = {record.id for record in children}
    for lab in records(db, 'laboratory'):
        if (
            lab.id not in deleting
            and {lab.data['datasetId'], lab.data.get('testDatasetId')} & deleting
        ):
            raise HTTPException(
                409, 'ETL result is referenced by an immutable laboratory'
            )
    for etl in records(db, 'etl'):
        if etl.id in deleting:
            continue
        if etl.data.get('latestDatasetId') in deleting:
            raise HTTPException(409, 'Dataset is the latest successful ETL result')
        for node in etl.data['definition']['nodes']:
            if node['parameters'].get('connectorId') in deleting:
                raise HTTPException(409, 'Connector is referenced by an ETL')
    files = [record for record in children if record.kind == 'source-file']
    for source in files:
        protect_source_file(db, source, deleting)


def protect_source_file(db, source, deleting):
    path = source.data['path']
    for connector in records(db, 'connector', source.parent_id):
        if (
            connector.id not in deleting
            and connector.data['configuration'].get('path') == path
        ):
            raise HTTPException(409, 'Source file is referenced by a connector')
    for etl in records(db, 'etl', source.parent_id):
        if etl.id not in deleting and any(
            node['parameters'].get('path') == path
            for node in etl.data['definition']['nodes']
        ):
            raise HTTPException(409, 'Source file is referenced by an ETL')
    for kind in ['etl-run', 'etl-preview']:
        for job in records(db, kind):
            if (
                job.id not in deleting
                and job.data['projectId'] == source.parent_id
                and job.data['status'] in {'queued', 'running'}
            ):
                raise HTTPException(
                    409, 'Source files cannot be deleted during active ETL jobs'
                )


def cleanup_etl_artifacts(record):
    if record.kind == 'dataset':
        dataset_path(record.data).unlink(missing_ok=True)
    elif record.kind == 'source-file':
        (DATA_DIR / 'sources' / record.parent_id / record.data['path']).unlink(
            missing_ok=True
        )
    elif record.kind == 'etl':
        shutil.rmtree(DATA_DIR / 'etl-results' / record.id, ignore_errors=True)
    elif record.kind == 'project':
        shutil.rmtree(DATA_DIR / 'sources' / record.id, ignore_errors=True)
