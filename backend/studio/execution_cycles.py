"""Accept immutable, idempotent refresh and deployment cycles."""

from copy import deepcopy
from dataclasses import dataclass

from fastapi import HTTPException
from studio.db import insert
from studio.dependency_graph import GraphBuilder
from studio.deployments import fingerprint, repeated
from studio.records import require
from studio.schedules import get_schedule


@dataclass(frozen=True)
class CycleRequest:
    purpose: str
    request_id: str
    cause: str = 'manual'
    due: str | None = None
    schedule: str | None = None


def deployment_graph(db, owner, request):
    if owner.data['status'] not in {'active', 'initializing'}:
        raise ValueError('Deployment is unavailable')
    if owner.data['status'] == 'initializing' and request.cause != 'initial':
        raise HTTPException(409, 'Deployment initialization is still in progress')
    if request.purpose not in {'training', 'inference'}:
        raise ValueError('Choose training or inference')
    builder = GraphBuilder(db, owner.parent_id, owner.data['resources'])
    if request.purpose == 'inference':
        return builder.graph('inference', owner.id)
    graph = builder.graph('etl', owner.data['trainingEtlId'])
    root = 'training:' + owner.id
    graph['nodes'][root] = {
        'key': root,
        'kind': 'training',
        'resourceId': owner.id,
        'dependencies': [graph['root']],
        'configuration': deepcopy(owner.data),
        'modelId': None,
    }
    graph['root'] = root
    return graph


def pin_models(db, graph, owner, request):
    for node in graph['nodes'].values():
        if node['kind'] != 'inference':
            continue
        producer = require(db, node['resourceId'], 'deployment')
        explicit = request.cause == 'manual' and producer.id == owner.id
        if get_schedule(db, producer.id, 'inference')['paused'] and not explicit:
            raise ValueError('Prediction producer inference is paused')
        node['modelId'] = producer.data['activeModelId']
        if not node['modelId']:
            raise ValueError('Prediction producer has no active model')


def launch_cycle(db, identifier, request):
    payload = {'purpose': request.purpose, 'cause': request.cause, 'due': request.due}
    previous = repeated(
        db, ('execution-cycle', identifier), request.request_id, payload
    )
    if previous:
        return previous.data
    owner = require(db, identifier)
    if owner.kind == 'deployment':
        graph = deployment_graph(db, owner, request)
    else:
        if request.purpose != 'refresh' or owner.kind not in {'etl', 'project-dataset'}:
            raise ValueError('Resource cannot be refreshed')
        graph = GraphBuilder(db, owner.parent_id).graph(
            'etl' if owner.kind == 'etl' else 'source', identifier
        )
    pin_models(db, graph, owner, request)
    return insert(
        db,
        'execution-cycle',
        {
            'requestId': request.request_id,
            'requestHash': fingerprint(payload),
            'projectId': owner.parent_id,
            'purpose': request.purpose,
            'cause': request.cause,
            'dueAt': request.due,
            'scheduleId': request.schedule,
            'scheduleSnapshot': deepcopy(get_schedule(db, identifier, request.purpose))
            if request.schedule
            else None,
            'graph': graph,
            'nodes': {},
            'status': 'queued',
            'error': None,
            'startedAt': None,
            'finishedAt': None,
        },
        identifier,
    )
