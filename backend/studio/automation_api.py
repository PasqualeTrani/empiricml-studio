"""Versioned deployment, scheduling, execution and snapshot lifecycle endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import text
from studio.automation_schemas import (
    CronInput,
    DeploymentInput,
    DeploymentPreviewInput,
    LaunchInput,
    RemovalInput,
    ScheduleInput,
    VersioningInput,
)
from studio.cron import canonical, occurrences
from studio.db import session, update
from studio.deployments import (
    create_deployment,
    preview_deployment,
    removal_impact,
    remove_deployment,
    summary,
)
from studio.execution_cycles import CycleRequest, launch_cycle
from studio.orchestration import execution_details
from studio.records import records, require
from studio.retention import lease, protections
from studio.schedules import get_schedule, save_schedule

router = APIRouter(prefix='/api/v1')


@router.post('/cron/preview')
def cron_preview(body: CronInput):
    expression = canonical(body.cron, body.timezone)
    return {
        'cron': expression,
        'timezone': body.timezone,
        'occurrences': [
            value.isoformat()
            for value in occurrences(
                expression, body.timezone, datetime.now(timezone.utc)
            )
        ],
    }


@router.get('/projects/{identifier}/deployments')
def deployments(identifier: str):
    with session() as db:
        require(db, identifier, 'project')
        return [summary(r.data) for r in records(db, 'deployment', identifier)]


@router.post('/projects/{identifier}/deployments', status_code=201)
def create(identifier: str, body: DeploymentInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return create_deployment(db, identifier, body)


@router.post('/projects/{identifier}/deployments/preview')
def preview(identifier: str, body: DeploymentPreviewInput):
    with session() as db:
        return preview_deployment(db, identifier, body)


@router.get('/deployments/{identifier}')
def detail(identifier: str):
    with session() as db:
        return require(db, identifier, 'deployment').data


@router.get('/deployments/{identifier}/models')
def models(identifier: str):
    with session() as db:
        require(db, identifier, 'deployment')
        return [
            {
                key: r.data.get(key)
                for key in [
                    'id',
                    'createdAt',
                    'runId',
                    'classes',
                    'versions',
                    'inputVersions',
                ]
            }
            for r in records(db, 'model-version', identifier)
        ]


@router.get('/resources/{identifier}/executions')
def executions(
    identifier: str, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100)
):
    with session() as db:
        require(db, identifier)
        rows = sorted(
            records(db, 'execution-cycle', identifier),
            key=lambda r: r.data['createdAt'],
            reverse=True,
        )
        return {
            'total': len(rows),
            'items': [
                {k: v for k, v in r.data.items() if k not in {'graph', 'nodes'}}
                for r in rows[offset : offset + limit]
            ],
        }


@router.get('/executions/{identifier}')
def execution(identifier: str):
    with session() as db:
        return execution_details(db, require(db, identifier, 'execution-cycle'))


@router.post('/resources/{identifier}/executions/{purpose}', status_code=202)
def launch(identifier: str, purpose: str, body: LaunchInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return launch_cycle(db, identifier, CycleRequest(purpose, body.requestId))


@router.get('/resources/{identifier}/schedules/{purpose}')
def read_schedule(identifier: str, purpose: str):
    with session() as db:
        return get_schedule(db, identifier, purpose)


@router.put('/resources/{identifier}/schedules/{purpose}')
def edit_schedule(identifier: str, purpose: str, body: ScheduleInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return save_schedule(db, (identifier, purpose), body)


@router.get('/deployments/{identifier}/removal-impact')
def impact(identifier: str):
    with session() as db:
        return removal_impact(db, identifier)


@router.post('/deployments/{identifier}/removal', status_code=202)
def remove(identifier: str, body: RemovalInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return remove_deployment(db, identifier, body)


@router.put('/project-datasets/{identifier}/versioning')
def versioning(identifier: str, body: VersioningInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        dataset = require(db, identifier, 'project-dataset')
        if not body.enabled and not body.confirmHistoryRemoval:
            raise HTTPException(
                409, 'Confirm that unprotected historical versions may be deleted'
            )
        update(dataset, versioningEnabled=body.enabled)
        return dataset.data


@router.get('/project-datasets/{identifier}/history')
def history(
    identifier: str, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100)
):
    with session() as db:
        require(db, identifier, 'project-dataset')
        protected = protections(db)
        versions = sorted(
            records(db, 'dataset', identifier),
            key=lambda r: r.data['createdAt'],
            reverse=True,
        )
        return {
            'total': len(versions),
            'items': [
                {
                    **{
                        key: r.data.get(key)
                        for key in ['id', 'createdAt', 'rows', 'columns', 'provenance']
                    },
                    'protections': protected.get(r.id, []),
                }
                for r in versions[offset : offset + limit]
            ],
        }


class LeaseInput(BaseModel):
    versions: list[str]
    leaseId: str | None = None


@router.post('/snapshot-leases')
def snapshot_lease(body: LeaseInput):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return lease(db, body.versions, body.leaseId)


@router.delete('/snapshot-leases/{identifier}', status_code=204)
def close_lease(identifier: str):
    with session() as db:
        db.delete(require(db, identifier, 'snapshot-lease'))
