"""Advance persistent cycles without holding workers while dependencies run."""

from copy import deepcopy

from studio.db import now, update
from studio.execution_cycles import CycleRequest, launch_cycle
from studio.records import records, require
from studio.refresh_jobs import ACTIVE, submit_node


def completed_job(db, state, kind):
    job = require(db, state['jobId']).data
    if job['status'] in ACTIVE:
        return state
    if job['status'] != 'completed':
        raise ValueError(job.get('error') or 'Dependency execution was interrupted')
    result_key = 'modelId' if kind == 'training' else 'versionId'
    return {**state, 'status': 'completed', result_key: job['result']['id']}


def advance_nodes(db, cycle):
    nodes = cycle['nodes']
    for key, node in cycle['graph']['nodes'].items():
        state = nodes.get(key)
        if state:
            if state['status'] == 'running':
                nodes[key] = completed_job(db, state, node['kind'])
            continue
        ready = all(
            nodes.get(dep, {}).get('status') == 'completed'
            for dep in node['dependencies']
        )
        if ready:
            state = submit_node(db, cycle, node, nodes)
            if state:
                nodes[key] = state
    return nodes.get(cycle['graph']['root'], {}).get('status') == 'completed'


def advance_cycle(db, record):
    cycle = deepcopy(record.data)
    update(record, status='running', startedAt=cycle['startedAt'] or now())
    try:
        done = advance_nodes(db, cycle)
        update(
            record,
            nodes=cycle['nodes'],
            status='completed' if done else 'running',
            finishedAt=now() if done else None,
        )
        if done:
            finish_initial(db, record)
    except Exception as error:
        update(
            record,
            nodes=cycle['nodes'],
            status='failed',
            error=str(error),
            finishedAt=now(),
        )
        finish_initial(db, record)


def finish_initial(db, cycle):
    if cycle.data['cause'] != 'initial':
        return
    owner = require(db, cycle.parent_id, 'deployment')
    if owner.data['status'] != 'initializing':
        return
    if cycle.data['status'] == 'completed' and cycle.data['purpose'] == 'training':
        try:
            launch_cycle(
                db,
                owner.id,
                CycleRequest(
                    'inference', 'initial-inference:' + owner.id, cause='initial'
                ),
            )
        except ValueError as error:
            update(owner, status='active', error=str(error))
    else:
        update(owner, status='active', error=cycle.data.get('error'))


def advance(db):
    for cycle in records(db, 'execution-cycle'):
        if cycle.data['status'] in ACTIVE:
            advance_cycle(db, cycle)


def execution_details(db, record):
    data = deepcopy(record.data)
    for key in data['graph']['nodes']:
        state = data['nodes'].get(
            key, {'status': 'blocked' if data['status'] == 'failed' else 'waiting'}
        )
        if state.get('jobId'):
            job = require(db, state['jobId']).data
            state = {
                **state,
                **{
                    field: job.get(field)
                    for field in [
                        'status',
                        'error',
                        'startedAt',
                        'finishedAt',
                        'inputVersions',
                        'modelId',
                    ]
                },
            }
            if job.get('result'):
                state['resultId'] = job['result']['id']
        data['nodes'][key] = state
    return data
