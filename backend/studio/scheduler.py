"""Single UTC scheduler; persisted deadlines and submissions share a transaction."""

import fcntl
import logging
import time
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import text
from studio.dataset_api import submit_producer
from studio.dataset_settings import next_run, settings
from studio.db import DATA_DIR, insert, session, update
from studio.records import records

logger = logging.getLogger(__name__)


def tick(moment=None, *, restarting=False):
    moment = moment or datetime.now(timezone.utc)
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        from studio.pipelines.scheduling import tick as pipeline_tick

        pipeline_tick(db, moment, restarting)
        for dataset in records(db, 'project-dataset'):
            if dataset.data.get('scheduleOwnerId'):
                continue
            cron = settings(dataset.data)['cron']
            deadline = dataset.data.get('nextRunAt')
            if not cron or not deadline or datetime.fromisoformat(deadline) > moment:
                continue
            process_due(db, dataset, moment, restarting)


def main():
    logging.basicConfig(level=logging.INFO)
    with (DATA_DIR / 'scheduler.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        tick(restarting=True)
        while True:
            try:
                tick()
                (DATA_DIR / 'scheduler.heartbeat').touch()
            except Exception:
                logger.exception('Scheduler tick failed')
            time.sleep(1)


def process_due(db, dataset, moment, restarting):
    # Collapse a downtime interval into one durable event with its bounds.
    # Never backfill, even if the restart occurs in the scheduled minute.
    deadline = dataset.data['nextRunAt']
    cron = settings(dataset.data)['cron']
    due = datetime.fromisoformat(deadline)
    reason = None
    job = None
    if restarting or (moment - due).total_seconds() >= 60:
        reason = 'Application unavailable at scheduled time'
    else:
        try:
            with db.begin_nested():
                job = submit_producer(db, dataset)
        except (ValueError, HTTPException) as error:
            reason = error.detail if isinstance(error, HTTPException) else str(error)
    insert(
        db,
        'schedule-event',
        {
            'scheduledAt': deadline,
            'observedAt': moment.isoformat(),
            'status': 'skipped' if reason else 'queued',
            'reason': reason,
            'jobId': job['id'] if job else None,
            'skippedThrough': moment.isoformat() if reason else None,
        },
        dataset.id,
    )
    update(dataset, nextRunAt=next_run(cron, moment))


if __name__ == '__main__':
    main()
