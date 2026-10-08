"""One worker owns the persistent queue; running jobs become interrupted on restart."""

import fcntl
import logging
import time

from sqlalchemy import select
from studio.db import DATA_DIR, Record, now, session, update
from studio.experiments import train
from studio.training import preview

logger = logging.getLogger(__name__)


def recover():
    with session() as db:
        for record in db.scalars(
            select(Record).where(Record.kind.in_(['experiment', 'preview']))
        ):
            if record.data['status'] == 'running':
                update(
                    record,
                    status='interrupted',
                    error='Worker restarted during execution; create a new run to retry.',
                )


def process_one():
    with session() as db:
        jobs = db.scalars(
            select(Record).where(Record.kind.in_(['experiment', 'preview']))
        ).all()
        queued = sorted(
            (r for r in jobs if r.data['status'] == 'queued'),
            key=lambda r: r.data['createdAt'],
        )
        if not queued:
            return False
        job = queued[0]
        identifier, kind, config = job.id, job.kind, job.data['configuration']
        lab = db.get(Record, job.parent_id).data
        dataset = db.get(Record, lab['datasetId']).data
        update(job, status='running', startedAt=now())
    try:
        result = (
            preview(dataset, lab, config)
            if kind == 'preview'
            else train(dataset, lab, config, identifier)
        )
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
    except Exception as error:
        logger.exception('Job %s failed', identifier)
        with session() as db:
            update(
                db.get(Record, identifier),
                status='failed',
                error=str(error),
                finishedAt=now(),
            )
    return True


def main():
    logging.basicConfig(level=logging.INFO)
    with (DATA_DIR / 'worker.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recover()
        while True:
            if not process_one():
                time.sleep(1)
            (DATA_DIR / 'worker.heartbeat').touch()


if __name__ == '__main__':
    main()
