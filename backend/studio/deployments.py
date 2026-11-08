"""Immutable deployment creation and dependency-aware lifecycle commands."""

import hashlib
import json
from copy import deepcopy

from fastapi import HTTPException
from studio.automation_schemas import ScheduleInput
from studio.best_experiment import require_complete
from studio.db import insert, update
from studio.dependency_graph import GraphBuilder, execution_definition, frozen_resources
from studio.deployment_consumers import read_consumers
from studio.records import records, require
from studio.schedules import save_schedule


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(',', ':')).encode()
    ).hexdigest()


def repeated(db, scope, request_id, payload):
    kind, parent = scope
    previous = next(
        (r for r in records(db, kind, parent) if r.data.get('requestId') == request_id),
        None,
    )
    if previous and previous.data.get('requestHash') != fingerprint(payload):
        raise HTTPException(
            409, 'Request identifier was already used for different parameters'
        )
    return previous


def create_deployment(db, project_id, body):
    require(db, project_id, 'project')
    payload = body.model_dump()
    previous = repeated(db, ('deployment', project_id), body.requestId, payload)
    if previous:
        return previous.data
    if any(r.data['name'] == body.name for r in records(db, 'deployment', project_id)):
        raise ValueError('Choose a distinct deployment name within this project')
    experiment, lab, graphs = deployment_inputs(db, project_id, body)
    data = insert(
        db,
        'deployment',
        {
            **payload,
            'requestHash': fingerprint(payload),
            'projectId': project_id,
            'configuration': deepcopy(experiment.data['configuration']),
            'laboratory': deepcopy(lab.data),
            'classes': deepcopy(experiment.data['result']['classes']),
            'experimentVersions': deepcopy(
                experiment.data['result'].get('versions', {})
            ),
            'resolvedParameters': deepcopy(
                next(iter(experiment.data['result'].get('folds', [])), {}).get(
                    'effectiveParameters', {}
                )
            ),
            'resources': frozen_resources(graphs),
            'status': 'initializing',
            'activeModelId': None,
            'error': None,
        },
        project_id,
    )
    output = insert(
        db,
        'project-dataset',
        {
            'name': body.name + ' — predizioni',
            'description': '',
            'projectId': project_id,
            'origin': 'prediction',
            'source': {'deploymentId': data['id']},
            'currentVersionId': None,
            'versioningEnabled': True,
        },
        project_id,
    )
    db.flush()
    deployment = require(db, data['id'])
    update(deployment, outputDatasetId=output['id'])
    for purpose, spec in [
        ('training', body.trainingSchedule),
        ('inference', body.inferenceSchedule),
    ]:
        save_schedule(
            db,
            (data['id'], purpose),
            ScheduleInput(**spec.model_dump(), revision=0, paused=False),
        )
    from studio.execution_cycles import CycleRequest, launch_cycle

    launch_cycle(
        db,
        data['id'],
        CycleRequest('training', 'initial:' + data['id'], cause='initial'),
    )
    return deployment.data


def deployment_inputs(db, project_id, body):
    experiment = require(db, body.experimentId, 'experiment')
    lab = require(db, experiment.parent_id, 'laboratory')
    if lab.parent_id != project_id:
        raise ValueError('Experiment belongs to another project')
    require_complete(db, lab.id, experiment.id)
    graphs = [
        GraphBuilder(db, project_id).graph('etl', identifier)
        for identifier in [body.trainingEtlId, body.inferenceEtlId]
    ]
    return experiment, lab, graphs


def preview_deployment(db, project_id, body):
    from studio.schedules import get_schedule

    _, _, graphs = deployment_inputs(db, project_id, body)
    resources = frozen_resources(graphs)
    return {
        'resources': resources,
        'replacedSchedules': [
            get_schedule(db, identifier)
            for identifier in dict.fromkeys([body.trainingEtlId, body.inferenceEtlId])
        ],
    }


def summary(data):
    return {
        key: data.get(key)
        for key in [
            'id',
            'name',
            'projectId',
            'status',
            'activeModelId',
            'outputDatasetId',
            'error',
            'createdAt',
            'updatedAt',
        ]
    }


def protect_logic(db, record, proposed):
    if record.kind == 'etl':
        changed = execution_definition(
            record.data['definition']
        ) != execution_definition(proposed['definition'])
    else:
        changed = record.data['source'] != proposed['source']
    if changed and any(
        record.id in r.data['resources']
        and r.data['status'] not in {'archived', 'deleted'}
        for r in records(db, 'deployment')
    ):
        raise HTTPException(
            409, 'This logic is frozen by a deployment; create a new resource'
        )


def removal_impact(db, identifier):
    deployment = require(db, identifier, 'deployment')
    affected = {identifier}
    datasets = {deployment.data['outputDatasetId']}
    etls = set()
    changed = True
    while changed:
        previous = (len(affected), len(datasets), len(etls))
        for etl in records(db, 'etl', deployment.parent_id):
            if any(
                n['parameters'].get('datasetId') in datasets
                for n in etl.data['definition']['nodes']
            ):
                etls.add(etl.id)
                datasets.update(filter(None, [etl.data.get('outputDatasetId')]))
        for item in records(db, 'deployment', deployment.parent_id):
            if set(item.data['resources']) & (datasets | etls):
                affected.add(item.id)
                datasets.add(item.data['outputDatasetId'])
        changed = previous != (len(affected), len(datasets), len(etls))
    result = {
        **read_consumers(db, datasets),
        'deployments': sorted(affected),
        'datasets': sorted(datasets),
        'etls': sorted(etls),
    }
    return {**result, 'impactToken': fingerprint(result)}


def remove_deployment(db, identifier, body):
    impact = removal_impact(db, identifier)
    if body.impactToken != impact['impactToken']:
        raise HTTPException(
            409, 'Dependencies changed; review the removal impact again'
        )
    for key in impact['deployments']:
        item = require(db, key, 'deployment')
        update(
            item,
            status='removing' if key == identifier else 'blocked',
            error=None if key == identifier else 'Prediction producer is unavailable',
        )
    for key in impact['etls']:
        update(require(db, key), automationBlockedBy=identifier)
    affected = set(impact['deployments'] + impact['etls'])
    for schedule in records(db, 'schedule'):
        if schedule.parent_id in affected:
            update(
                schedule,
                paused=True,
                pendingDue=None,
                revision=schedule.data['revision'] + 1,
            )
    for cycle in records(db, 'execution-cycle'):
        if cycle.parent_id in affected and cycle.data['status'] == 'queued':
            update(cycle, status='cancelled')
    update(require(db, identifier), removalAction=body.action)
    return impact


def finish_removals(db):
    for deployment in records(db, 'deployment'):
        if deployment.data['status'] != 'removing':
            continue
        if active_model_jobs(db, deployment.id):
            continue
        if active_cycles(db, deployment.id):
            continue
        update(
            deployment,
            status='archived'
            if deployment.data['removalAction'] == 'archive'
            else 'deleted',
        )
        if deployment.data['status'] == 'deleted':
            from studio.deployment_cleanup import retire_unreferenced

            retire_unreferenced(db, deployment)
        # Referenced artifacts remain addressable through provenance after removal.
        update(
            require(db, deployment.data['outputDatasetId']), producerUnavailable=True
        )


def active_model_jobs(db, identifier):
    return any(
        job.data['status'] in {'queued', 'running'}
        for kind in ['deployment-training', 'deployment-inference']
        for job in records(db, kind, identifier)
    )


def active_cycles(db, identifier):
    return any(
        c.data['status'] in {'queued', 'running'}
        and any(
            n['resourceId'] == identifier for n in c.data['graph']['nodes'].values()
        )
        for c in records(db, 'execution-cycle')
    )
