"""Each worker owns assigned job kinds and recovers only its interrupted jobs."""

import fcntl
import logging
import os
import time
from threading import Event, Thread

from sqlalchemy import select, text
from studio.best_experiment import execution_reference, promote_best
from studio.db import DATA_DIR, Record, now, session, update
from studio.etl_execution import cleanup_output, process_etl
from studio.etls import ETL_JOBS

logger = logging.getLogger(__name__)


def worker_kinds():
    if os.environ.get('STUDIO_WORKER_ROLE') == 'preview':
        return ['etl-preview']
    if os.environ.get('STUDIO_WORKER_ROLE') == 'data':
        return [*(ETL_JOBS - {'etl-preview'}), 'deployment-inference']
    return [
        'deployment-training',
        'experiment',
        'preview',
        'feature-importance',
        'feature-selection',
        'test-evaluation',
    ]


def recover():
    with session() as db:
        for record in db.scalars(select(Record).where(Record.kind.in_(worker_kinds()))):
            if record.data['status'] == 'running':
                if record.kind in ETL_JOBS:
                    cleanup_output(record.data, record.kind)
                elif record.kind.startswith('deployment-'):
                    from studio.deployment_execution import cleanup_deployment

                    cleanup_deployment(record.data, record.kind)
                update(
                    record,
                    status='interrupted',
                    finishedAt=now(),
                    error='Worker restarted during execution; create a new run to retry.',
                )


def process_one():
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        jobs = db.scalars(select(Record).where(Record.kind.in_(worker_kinds()))).all()
        queued = sorted(
            (r for r in jobs if r.data['status'] == 'queued'),
            key=lambda r: r.data['createdAt'],
        )
        if not queued:
            return False
        job = queued[0]
        identifier, kind, config = job.id, job.kind, job.data['configuration']
        job_values = job.data
        if kind not in ETL_JOBS and not kind.startswith('deployment-'):
            lab, dataset, test_dataset = laboratory_inputs(db, job_values)
        if kind == 'experiment' and not prepare_execution(db, job, lab):
            return True
        update(job, status='running', startedAt=now())
        job_values = job.data
    if kind.startswith('deployment-'):
        from studio.deployment_execution import process_deployment

        process_deployment(job_values, kind)
        return True
    if kind in ETL_JOBS:
        process_etl(job_values, kind)
        return True
    from studio.analyses import evaluate_test
    from studio.importance import analyze_importance
    from studio.training import preview

    try:
        if kind == 'feature-selection':
            result = select_job_features(dataset, lab, job_values)
        elif kind == 'test-evaluation':
            result = evaluate_test(dataset, test_dataset, lab, job_values)
        elif kind == 'feature-importance':
            result = analyze_importance(dataset, lab, job_values)
        elif kind == 'preview':
            result = preview(dataset, lab, config)
        else:
            result = train_experiment(dataset, lab, job_values, test_dataset)
        complete_job(identifier, kind, lab, result)
    except Exception as error:
        logger.exception('Job %s failed', identifier)
        with session() as db:
            if kind == 'feature-selection':
                from studio.feature_selection import fail_selection_children

                fail_selection_children(db, identifier, error)
            update(
                db.get(Record, identifier),
                status='failed',
                error=str(error),
                finishedAt=now(),
            )
    return True


def train_experiment(dataset, lab, job, test_dataset):
    # Spawned data processes reimport this module before running their ETL target.
    from studio.experiment_evaluation import train_experiment as execute

    return execute(dataset, lab, job, test_dataset)


def laboratory_inputs(db, job):
    lab = db.get(Record, job['labId']).data
    dataset = db.get(Record, lab['datasetId']).data
    test_dataset = (
        db.get(Record, job['testDatasetId']).data if job.get('testDatasetId') else None
    )
    return lab, dataset, test_dataset


def main():
    logging.basicConfig(level=logging.INFO)
    role = os.environ.get('STUDIO_WORKER_ROLE', 'main')
    name = {'preview': 'preview-worker', 'data': 'data-worker', 'main': 'worker'}[role]
    with (DATA_DIR / f'{name}.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recover()
        stopped = Event()
        Thread(target=heartbeat, args=(name, stopped), daemon=True).start()
        while True:
            if not process_one():
                time.sleep(1)
            (DATA_DIR / f'{name}.heartbeat').touch()


def heartbeat(name, stopped):
    while not stopped.wait(5):
        (DATA_DIR / f'{name}.heartbeat').touch()


def complete_job(identifier, kind, lab, result):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        native_id = None
        status = 'completed'
        if kind == 'experiment':
            result, native_id, lab_values = result
            update(db.get(Record, lab['id']), **lab_values)
            if result.get('execution', {}).get('stopped'):
                status = 'stopped'
        update(
            db.get(Record, identifier),
            nativeExperimentId=native_id,
            status=status,
            result=result,
            finishedAt=now(),
        )

        if kind == 'experiment':
            promote_best(db.get(Record, lab['id']), db.get(Record, identifier).data)


def select_job_features(dataset, lab, job_values):
    from studio.analyses import select_features
    from studio.feature_selection import run_selection

    if job_values.get('analysisMode') == 'saved-folds':
        return run_selection(job_values)
    return select_features(dataset, lab, job_values)


def prepare_execution(db, job, lab):
    try:
        reference = execution_reference(db, lab, job.data.get('executionOptions', {}))
    except ValueError as error:
        update(job, status='failed', error=str(error), finishedAt=now())
        return False
    if reference:
        update(job, executionReference=reference)
    return True


if __name__ == '__main__':
    main()
