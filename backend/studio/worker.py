"""Each worker owns assigned job kinds and recovers only its interrupted jobs."""

import fcntl
import logging
import os
import time

from sqlalchemy import select, text
from studio.analyses import evaluate_test, select_features
from studio.db import DATA_DIR, Record, now, session, update
from studio.etl_execution import cleanup_output, process_etl
from studio.etls import ETL_JOBS
from studio.experiment_evaluation import train_experiment
from studio.feature_selection import fail_selection_children, run_selection
from studio.importance import analyze_importance
from studio.training import preview

logger = logging.getLogger(__name__)


def worker_kinds():
    if os.environ.get('STUDIO_WORKER_ROLE') == 'preview':
        return ['etl-preview']
    return [
        *(ETL_JOBS - {'etl-preview'}),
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
                update(
                    record,
                    status='interrupted',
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
        if kind not in ETL_JOBS:
            lab = db.get(Record, job.data['labId']).data
            dataset = db.get(Record, lab['datasetId']).data
            test_dataset = (
                db.get(Record, job_values['testDatasetId']).data
                if job_values.get('testDatasetId')
                else None
            )
        update(job, status='running', startedAt=now())
    if kind in ETL_JOBS:
        process_etl(job_values, kind)
        return True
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
                fail_selection_children(db, identifier, error)
            update(
                db.get(Record, identifier),
                status='failed',
                error=str(error),
                finishedAt=now(),
            )
    return True


def main():
    logging.basicConfig(level=logging.INFO)
    name = (
        'preview-worker'
        if os.environ.get('STUDIO_WORKER_ROLE') == 'preview'
        else 'worker'
    )
    with (DATA_DIR / f'{name}.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recover()
        while True:
            if not process_one():
                time.sleep(1)
            (DATA_DIR / f'{name}.heartbeat').touch()


def complete_job(identifier, kind, lab, result):
    with session() as db:
        native_id = None
        if kind == 'experiment':
            result, native_id, lab_values = result
            update(db.get(Record, lab['id']), **lab_values)
        update(
            db.get(Record, identifier),
            nativeExperimentId=native_id,
            status='completed',
            result=result,
            finishedAt=now(),
        )


def select_job_features(dataset, lab, job_values):
    if job_values.get('analysisMode') == 'saved-folds':
        return run_selection(job_values)
    return select_features(dataset, lab, job_values)


if __name__ == '__main__':
    main()
