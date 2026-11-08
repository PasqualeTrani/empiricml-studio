"""Revision-guarded schedules and deployment precedence."""

from datetime import datetime, timezone

from fastapi import HTTPException
from studio.cron import canonical, occurrences
from studio.db import Record, insert_record, update
from studio.records import records, require


def utc_now():
    return datetime.now(timezone.utc)


def schedule_owner(db, identifier):
    resource = require(db, identifier)
    if resource.kind == 'project-dataset':
        if resource.data['origin'] == 'etl':
            return require(db, resource.data['source']['etlId'], 'etl')
        if resource.data['origin'] == 'prediction':
            return require(db, resource.data['source']['deploymentId'], 'deployment')
    if resource.kind not in {'project-dataset', 'etl', 'deployment'}:
        raise ValueError('Resource cannot be scheduled')
    return resource


def controllers(db, owner):
    if owner.kind == 'deployment':
        return []
    return [
        r.id
        for r in records(db, 'deployment', owner.parent_id)
        if r.data['status'] not in {'archived', 'deleted'}
        and owner.id in {r.data['trainingEtlId'], r.data['inferenceEtlId']}
    ]


def get_schedule(db, identifier, purpose='refresh'):
    owner = schedule_owner(db, identifier)
    if owner.kind == 'deployment' and purpose == 'refresh':
        purpose = 'inference'
    if purpose not in (
        {'training', 'inference'} if owner.kind == 'deployment' else {'refresh'}
    ):
        raise ValueError('Invalid schedule purpose')
    key = f'schedule:{owner.id}:{purpose}'
    record = db.get(Record, key)
    values = (
        record.data
        if record
        else {
            'id': key,
            'ownerId': owner.id,
            'purpose': purpose,
            'cron': '0 0 * * *',
            'timezone': 'UTC',
            'revision': 0,
            'paused': True,
            'nextDue': None,
            'pendingDue': None,
        }
    )
    imposed = controllers(db, owner)
    return {
        **values,
        'controlledBy': imposed,
        'effective': not values['paused']
        and not imposed
        and (owner.kind != 'deployment' or owner.data['status'] == 'active'),
    }


def save_schedule(db, target, body, clock=None):
    identifier, purpose = target
    clock = clock or utc_now()
    current = get_schedule(db, identifier, purpose)
    if current['revision'] != body.revision:
        raise HTTPException(409, 'Schedule changed; reload before saving')
    owner = schedule_owner(db, identifier)
    if owner.kind == 'deployment' and owner.data['status'] not in {
        'active',
        'initializing',
    }:
        raise HTTPException(409, 'Deployment is unavailable')
    if not body.paused and owner.data.get('automationBlockedBy'):
        raise HTTPException(409, 'A required prediction producer is unavailable')
    expression = canonical(body.cron, body.timezone)
    next_due = occurrences(expression, body.timezone, clock, 1)[0].isoformat()
    values = {
        key: value
        for key, value in current.items()
        if key not in {'controlledBy', 'effective'}
    }
    values.update(
        cron=expression,
        timezone=body.timezone,
        paused=body.paused,
        revision=body.revision + 1,
        nextDue=next_due,
        pendingDue=None,
    )
    record = db.get(Record, current['id'])
    if record:
        update(record, **values)
    else:
        insert_record(
            db,
            Record(id=current['id'], kind='schedule', parent_id=owner.id, data=values),
        )
    if body.paused:
        for cycle in records(db, 'execution-cycle'):
            if (
                cycle.data.get('scheduleId') == current['id']
                and cycle.data['status'] == 'queued'
            ):
                update(cycle, status='cancelled', finishedAt=clock.isoformat())
    return get_schedule(db, identifier, purpose)
