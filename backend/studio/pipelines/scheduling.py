"""Nonblocking producer dependencies with exact output identity and no retries."""

from datetime import datetime

from fastapi import HTTPException
from studio.dataset_api import submit_producer
from studio.dataset_settings import next_run
from studio.db import insert, now, update
from studio.pipelines.ownership import producer_jobs
from studio.pipelines.storage import ensure_idle, submit
from studio.records import records, require


def tick(db, moment, restarting):
    settle_dependencies(db)
    for pipeline in records(db, 'trained-pipeline'):
        deadline = pipeline.data.get('nextRunAt')
        if (
            not pipeline.data.get('cron')
            or not deadline
            or datetime.fromisoformat(deadline) > moment
        ):
            continue
        process_due(db, pipeline, moment, restarting)


def process_due(db, pipeline, moment, restarting):
    deadline = pipeline.data['nextRunAt']
    reason, run = None, None
    if restarting or (moment - datetime.fromisoformat(deadline)).total_seconds() >= 60:
        reason = 'Application unavailable at scheduled time'
    else:
        try:
            with db.begin_nested():
                run = start_scheduled(db, pipeline)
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
            'jobId': run['id'] if run else None,
        },
        pipeline.id,
    )
    update(pipeline, nextRunAt=next_run(pipeline.data['cron'], moment))


def settle_dependencies(db):
    for run in records(db, 'pipeline-run'):
        if run.data['status'] != 'waiting':
            continue
        producer = require(db, run.data['producerJobId'])
        status = producer.data['status']
        if status in {'failed', 'interrupted'}:
            update(
                run,
                status=status,
                error=producer.data.get('error') or 'Dataset loading failed',
                finishedAt=now(),
            )
        elif status == 'completed':
            # The producer allocated this immutable identifier at submission.
            version = producer.data['output']['versionId']
            require(db, version, 'dataset')
            update(run, status='queued', snapshotId=version)


def start_scheduled(db, pipeline):
    ensure_idle(db, pipeline)
    dataset = require(db, pipeline.data['projectDatasetId'], 'project-dataset')
    active = [
        j
        for j in producer_jobs(db, dataset)
        if j.data['status'] in {'queued', 'running'}
    ]
    producer = active[0].data if active else submit_producer(db, dataset)
    return submit(db, pipeline, producer)
