"""Protect deployment definitions and recursive retained provenance on deletion."""

from fastapi import HTTPException
from studio.records import records
from studio.retention import protections


def protect_deployments(db, deleting, project_deletion):
    for deployment in records(db, 'deployment'):
        if deployment.id in deleting:
            if not project_deletion:
                raise HTTPException(
                    409, 'Use the deployment removal preview and confirmation'
                )
            continue
        if deployment.data['status'] in {'archived', 'deleted'}:
            continue
        dependencies = set(deployment.data['resources']) | {
            deployment.data['outputDatasetId']
        }
        if dependencies & deleting:
            raise HTTPException(409, 'Resource is frozen by a deployment')


def protect_automation(db, children):
    deleting = {r.id for r in children}
    project_deletion = any(r.kind == 'project' for r in children)
    if children[0].kind in {
        'model-version',
        'schedule',
        'execution-cycle',
        'deployment-training',
        'deployment-inference',
        'snapshot-lease',
    }:
        raise HTTPException(409, 'Use the dedicated automation lifecycle endpoint')
    protect_deployments(db, deleting, project_deletion)
    if project_deletion:
        return
    protect_execution_jobs(db, deleting)
    protected = protections(db, excluded=deleting)
    for child in children:
        reasons = protected.get(child.id, [])
        if any(reason != 'Current version' for reason in reasons):
            raise HTTPException(
                409, 'Snapshot is required by retained provenance or an open session'
            )


def protect_execution_jobs(db, deleting):
    for cycle in records(db, 'execution-cycle'):
        if cycle.id in deleting:
            continue
        job_ids = {node.get('jobId') for node in cycle.data['nodes'].values()}
        if job_ids & deleting:
            raise HTTPException(409, 'Job is referenced by retained execution history')
