"""One generation and one query lane, without training initialization."""

import fcntl
import shutil
import time
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import select, text
from studio.db import DATA_DIR, Record, now, session, update
from studio.notebook_cache import prune_cache
from studio.notebook_execution import process_notebook
from studio.notebook_storage import cleanup_job, cleanup_orphans

KINDS = ('notebook-run', 'notebook-query')


def recover():
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        cleanup_orphans(db)
        for record in db.scalars(
            select(Record).where(
                Record.kind.in_(KINDS), Record.data['status'].as_string() == 'running'
            )
        ):
            if record.data['status'] == 'running':
                cleanup_job(record.data)
                update(
                    record,
                    status='interrupted',
                    error='Notebook worker restarted; submit a new request to retry.',
                    finishedAt=now(),
                )
    shutil.rmtree(DATA_DIR / 'notebook-jobs', ignore_errors=True)
    prune_cache()


def claim(kind):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        record = db.scalar(
            select(Record)
            .where(Record.kind == kind, Record.data['status'].as_string() == 'queued')
            .order_by(Record.data['createdAt'].as_string(), Record.id)
            .limit(1)
        )
        if record is None:
            return None
        update(record, status='running', startedAt=now())
        return record.data


def main():
    with (DATA_DIR / 'notebook-worker.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recover()
        with ThreadPoolExecutor(max_workers=2) as executor:
            active = {}
            while True:
                for kind in KINDS:
                    if kind not in active or active[kind].done():
                        job = claim(kind)
                        if job:
                            active[kind] = executor.submit(process_notebook, job, kind)
                prune_cache()
                (DATA_DIR / 'notebook-worker.heartbeat').touch()
                time.sleep(0.25)


if __name__ == '__main__':
    main()
