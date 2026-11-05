"""Dependency checks across project resources, including queued snapshots."""

import shutil

from fastapi import HTTPException
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, update
from studio.etls import ETL_JOBS
from studio.records import records


def protect_etl_dependencies(db, children):
    deleting = {record.id for record in children}
    if any(
        record.kind == 'notebook-chart' and record.parent_id not in deleting
        for record in children
    ):
        raise HTTPException(
            409, 'Chart resources are retained until their Notebook is deleted'
        )
    for dataset in records(db, 'project-dataset'):
        if dataset.id not in deleting and (
            {
                dataset.data['source'].get('connectorId'),
                dataset.data['source'].get('etlId'),
                dataset.data.get('currentVersionId'),
            }
            & deleting
        ):
            raise HTTPException(409, 'Resource is referenced by a project dataset')
    protect_active_jobs(db, deleting)
    if any(r.kind == 'dataset' and r.parent_id not in deleting for r in children):
        raise HTTPException(409, 'Versions are retained until their dataset is deleted')
    for lab in records(db, 'laboratory'):
        if (
            lab.id not in deleting
            and {lab.data['datasetId'], lab.data.get('testDatasetId')} & deleting
        ):
            raise HTTPException(
                409, 'ETL result is referenced by an immutable laboratory'
            )
    protect_etl_references(db, deleting)


def protect_etl_references(db, deleting):
    for etl in records(db, 'etl'):
        if etl.id in deleting:
            continue
        if etl.data.get('outputDatasetId') in deleting:
            update(etl, outputDatasetId=None, latestDatasetId=None)
        for node in etl.data['definition']['nodes']:
            if node['parameters'].get('datasetId') in deleting:
                raise HTTPException(409, 'Dataset is referenced by an ETL')


def protect_active_jobs(db, deleting):
    for kind in ETL_JOBS:
        for job in records(db, kind):
            if job.id not in deleting and job.data['status'] in {'queued', 'running'}:
                references = (
                    set(job.data.get('inputVersions', {}).keys())
                    | set(job.data.get('inputVersions', {}).values())
                    | set(job.data.get('connectors', {}).keys())
                )
                references.add((job.data.get('output') or {}).get('projectDatasetId'))
                if references & deleting:
                    raise HTTPException(409, 'Resource is referenced by an active job')


def cleanup_etl_artifacts(record, db):
    if record.kind == 'diagram':
        from sqlalchemy import event
        from studio.notebook_storage import remove_notebook_files

        event.listen(
            db, 'after_commit', lambda _: remove_notebook_files(record.id), once=True
        )
    elif record.kind == 'dataset':
        dataset_path(record.data).unlink(missing_ok=True)
    elif record.kind == 'project' and record.data.get('storageKey'):
        shutil.rmtree(
            DATA_DIR / 'projects' / record.data['storageKey'], ignore_errors=True
        )
