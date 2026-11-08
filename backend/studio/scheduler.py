"""Single persistent scheduler; calculations are delegated to role-owned workers."""

import fcntl
import logging
import time
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import text
from studio.cron import occurrences
from studio.db import DATA_DIR, session, update
from studio.deployments import finish_removals
from studio.execution_cycles import CycleRequest, launch_cycle
from studio.orchestration import ACTIVE, advance
from studio.records import records
from studio.schedules import get_schedule, utc_now


def next_due(schedule, clock):
    return occurrences(schedule['cron'], schedule['timezone'], clock, 1)[0].isoformat()


def recover(clock=None):
    clock = clock or utc_now()
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        for schedule in records(db, 'schedule'):
            update(schedule, nextDue=next_due(schedule.data, clock))


def publish_due(db, record, clock):
    schedule = get_schedule(db, record.parent_id, record.data['purpose'])
    if not schedule['effective']:
        update(record, nextDue=next_due(schedule, clock), pendingDue=None)
        return
    due = schedule.get('nextDue')
    elapsed = due and datetime.fromisoformat(due) <= clock
    active = any(
        c.data.get('scheduleId') == record.id and c.data['status'] in ACTIVE
        for c in records(db, 'execution-cycle')
    )
    if elapsed:
        update(record, nextDue=next_due(schedule, clock))
    if active:
        if elapsed:
            update(record, pendingDue=due)
        return
    accepted = schedule.get('pendingDue') or (due if elapsed else None)
    if not accepted:
        return
    try:
        launch_cycle(
            db,
            record.parent_id,
            CycleRequest(
                schedule['purpose'],
                f'{record.id}:{schedule["revision"]}:{accepted}',
                cause='schedule',
                due=accepted,
                schedule=record.id,
            ),
        )
        update(record, pendingDue=None, error=None)
    except (ValueError, LookupError, HTTPException) as error:
        update(record, pendingDue=None, error=str(error))


def tick(clock=None):
    clock = clock or utc_now()
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        advance(db)
        finish_removals(db)
        for schedule in records(db, 'schedule'):
            publish_due(db, schedule, clock)
    from studio.retention import cleanup_versions

    cleanup_versions()
    from studio.deployment_cleanup import cleanup_models

    cleanup_models()


def main():
    logging.basicConfig(level=logging.INFO)
    with (DATA_DIR / 'scheduler.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recover()
        while True:
            try:
                tick()
            except Exception:
                logging.exception('Scheduler tick failed')
            (DATA_DIR / 'scheduler.heartbeat').touch()
            time.sleep(1)


if __name__ == '__main__':
    main()
