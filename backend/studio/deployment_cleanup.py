"""Delete only unreferenced model artifacts after lifecycle state commits."""

import shutil

from studio.db import DATA_DIR, Record, insert_record, session
from studio.records import records


def referenced_models(db, deployment_id):
    referenced = set()
    for version in records(db, 'dataset'):
        model_id = (version.data.get('provenance') or {}).get('modelId')
        if model_id:
            referenced.add(model_id)
    for cycle in records(db, 'execution-cycle'):
        if cycle.parent_id != deployment_id:
            referenced.update(
                node.get('modelId') for node in cycle.data['graph']['nodes'].values()
            )
    return referenced


def retire_unreferenced(db, deployment):
    referenced = referenced_models(db, deployment.id)
    retained_jobs = referenced_jobs(db, deployment.id)
    for model in records(db, 'model-version', deployment.id):
        if model.id not in referenced:
            queue_deleted_model(db, model)
            db.delete(model)
        else:
            retained_jobs.add(model.data['runId'])
    for kind in ['execution-cycle', 'deployment-training', 'deployment-inference']:
        for record in records(db, kind, deployment.id):
            if record.id not in retained_jobs:
                db.delete(record)


def referenced_jobs(db, deployment_id):
    return {
        node.get('jobId')
        for cycle in records(db, 'execution-cycle')
        if cycle.parent_id != deployment_id
        for node in cycle.data['nodes'].values()
    }


def queue_deleted_model(db, model):
    if model.kind != 'model-version':
        return
    insert_record(
        db,
        Record(
            id='model-cleanup:' + model.id,
            kind='model-cleanup',
            data={'path': model.data['path']},
        ),
    )


def cleanup_models():
    with session() as db:
        pending = [(r.id, r.data['path']) for r in records(db, 'model-cleanup')]
    for identifier, path in pending:
        directory = (DATA_DIR / path).parent
        if not directory.is_relative_to(DATA_DIR / 'deployments'):
            raise ValueError('Invalid model cleanup path')
        try:
            shutil.rmtree(directory)
        except FileNotFoundError:
            pass
        with session() as db:
            record = db.get(Record, identifier)
            if record:
                db.delete(record)
