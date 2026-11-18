"""Recoverable hard-link projection and immutable-file cleanup."""

import os

from studio.dataset_generations import partitions
from studio.dataset_paths import dataset_path
from studio.db import DATA_DIR, Record, update
from studio.records import records, require


def tree_root(db, record):
    project = require(db, record.parent_id, 'project').data
    return (
        DATA_DIR
        / 'projects'
        / project['storageKey']
        / 'datasets'
        / record.data['storageKey']
    )


def reconcile(db, record):
    """Links are a recoverable projection; readers always use immutable paths."""
    if not record.data.get('storageKey') or 'partitions' not in record.data:
        return
    root = tree_root(db, record)
    expected = set()
    for partition in partitions(record.data):
        target = root / partition['logicalPath']
        expected.add(target)
        source = dataset_path(partition)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists() and os.path.samefile(target, source):
            continue
        temporary = target.with_suffix('.link')
        temporary.unlink(missing_ok=True)
        os.link(source, temporary)
        os.replace(temporary, target)
    for target in root.rglob('*'):
        logical = target.name in {'data.parquet', 'data.link'}
        legacy = 'versions' in target.relative_to(root).parts
        if target.is_file() and target not in expected and logical and not legacy:
            target.unlink()


def recover_storage():
    """Rebuild committed links and remove only unpublished, unleased files."""
    from sqlalchemy import text
    from studio.db import session

    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        for record in records(db, 'project-dataset'):
            reconcile(db, record)
        retained = {str(dataset_path(r.data)) for r in records(db, 'dataset')}
        for kind in ('etl-run', 'datascript-run'):
            for job in records(db, kind):
                if job.data['status'] in {'queued', 'running'}:
                    retained.add(str(dataset_path(job.data['output'])))
        for path in (DATA_DIR / 'projects').glob('*/.dataset-snapshots/*/*/*'):
            if path.is_file() and str(path.with_suffix('.parquet')) not in retained:
                path.unlink()


def record_start(job_id, started):
    """Persist the first actual container start, independently of queue/finish time."""
    from sqlalchemy import text
    from studio.db import session

    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = db.get(Record, job_id)
        if record and not record.data.get('producerStartedAt'):
            update(record, producerStartedAt=started, startedAt=started)
