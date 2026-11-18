"""Protect current and historical inputs and clean artifacts only after commit."""

import shutil

from fastapi import HTTPException
from sqlalchemy import event
from studio.db import DATA_DIR
from studio.pipelines.ownership import release
from studio.records import records


def protect(db, children):
    deleting = {r.id for r in children}
    protect_history(children, deleting)
    protect_inputs(db, deleting)
    protect_model_references(db, deleting)
    for record in children:
        if record.kind == 'trained-pipeline':
            release(db, record)
            path = DATA_DIR / 'pipelines' / record.id
            event.listen(
                db,
                'after_commit',
                lambda _, p=path: shutil.rmtree(p, ignore_errors=True),
                once=True,
            )


def protect_inputs(db, deleting):
    for kind in ('trained-pipeline', 'pipeline-run', 'pipeline-preview'):
        for record in records(db, kind):
            if not protects_inputs(record, deleting):
                continue
            references = {
                record.data.get('projectDatasetId'),
                record.data.get('snapshotId'),
            }
            if record.data.get('status') == 'waiting':
                references.add(record.data.get('producerJobId'))
            if references & deleting:
                raise HTTPException(
                    409, 'Resource is referenced by a pipeline or training history'
                )


def protect_model_references(db, deleting):
    for etl in records(db, 'etl'):
        if etl.id in deleting:
            continue
        referenced = {
            node['parameters'].get('pipelineId')
            for node in etl.data['definition']['nodes']
            if node['operation'] == 'pipeline'
        }
        if referenced & deleting:
            raise HTTPException(409, 'Pipeline is referenced by an ETL')


def protects_inputs(record, deleting):
    if record.id in deleting:
        return False
    return record.kind != 'pipeline-preview' or record.data['status'] in {
        'queued',
        'running',
    }


def protect_history(children, deleting):
    if any(r.kind == 'pipeline-run' and r.parent_id not in deleting for r in children):
        raise HTTPException(
            409, 'Training history is retained until its pipeline is deleted'
        )
