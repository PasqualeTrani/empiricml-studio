"""Revision checks and immutable submission snapshots in caller-owned transactions."""

import keyword
from copy import deepcopy
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from studio.datascripts.validation import validate
from studio.dataset_settings import DatasetSettings
from studio.db import insert, update
from studio.project_datasets import output_snapshot
from studio.project_environments import environment
from studio.records import records, require
from studio.schemas import ProjectInput

ACTIVE = {'queued', 'running'}
DEFAULT_CODE = 'import polars as pl\n\n\ndef main():\n    pass\n'


class DatascriptInput(ProjectInput):
    datasetSettings: DatasetSettings | None = None
    code: str = Field(default=DEFAULT_CODE, max_length=65536)
    connections: dict[str, str] = Field(default_factory=dict, max_length=50)
    files: dict[str, str] = Field(default_factory=dict, max_length=50)
    mode: Literal['code', 'connection', 'file'] = 'code'
    source: dict[str, Any] = Field(default_factory=dict)
    lastTemplate: str = Field(default=DEFAULT_CODE, max_length=65536)


class DatascriptUpdate(DatascriptInput):
    revision: int = Field(ge=1)


class Submission(BaseModel):
    revision: int = Field(ge=1)


def connection_snapshot(db, project_id, connections):
    result = {}
    for alias, identifier in connections.items():
        validate_alias(alias)
        record = require(db, identifier, 'connector')
        if record.parent_id != project_id:
            raise ValueError('Connection belongs to another project')
        result[alias] = deepcopy(record.data)
    return result


def save(db, project_id, body, record=None):
    require(db, project_id, 'project')
    from studio.project_files import snapshot

    connection_snapshot(db, project_id, body.connections)
    snapshot(db, project_id, body.files)
    source_id = body.source.get('fileId' if body.mode == 'file' else 'connectorId')
    if body.mode != 'code' and source_id:
        associations = body.files if body.mode == 'file' else body.connections
        if associations.get('source') != source_id:
            raise ValueError(
                'The selected source must remain associated with the Datascript'
            )
    values = body.model_dump(exclude={'revision', 'datasetSettings'})
    if record:
        if body.revision != record.data['revision']:
            raise HTTPException(
                409, 'Datascript revision conflict; reload before editing'
            )
        if body.datasetSettings and record.data.get('outputDatasetId'):
            from studio.project_datasets import configure

            configure(
                db,
                require(db, record.data['outputDatasetId']),
                body.datasetSettings.model_dump(),
            )
        update(record, **values, revision=body.revision + 1)
        return record.data
    script = insert(
        db,
        'datascript',
        {
            **values,
            'projectId': project_id,
            'revision': 1,
            'outputDatasetId': None,
            'lastStartedAt': None,
        },
        project_id,
    )

    db.flush()
    from studio.project_datasets import create_output

    record = require(db, script['id'])
    create_output(
        db,
        record,
        'datascript',
        body.datasetSettings.model_dump() if body.datasetSettings else None,
    )
    return record.data


def validate_alias(alias):
    if not alias.isidentifier() or keyword.iskeyword(alias):
        raise ValueError('Resource aliases must be valid Python identifiers')


def submit(db, identifier, revision):
    record = require(db, identifier, 'datascript')
    config = record.data
    if config['revision'] != revision:
        raise HTTPException(409, 'Datascript revision conflict; save before running')
    if any(
        r.data['status'] in ACTIVE for r in records(db, 'datascript-run', identifier)
    ):
        raise HTTPException(409, 'This Datascript already has an active run')
    validate(config['code'])
    state = environment(db, record.parent_id).data
    if not state['activeVersion'] or state['operation']['status'] == 'approved':
        raise HTTPException(
            409,
            'Project Python environment is not ready; open Libraries and wait for preparation',
        )
    connections = connection_snapshot(db, record.parent_id, config['connections'])
    from studio.project_files import snapshot

    files = snapshot(db, record.parent_id, config['files'])
    dataset_id = config.get('outputDatasetId')
    if not dataset_id:
        from studio.project_datasets import create_output

        dataset_id = create_output(db, record, 'datascript')
    output = output_snapshot(db, require(db, dataset_id, 'project-dataset').data)
    return insert(
        db,
        'datascript-run',
        {
            'name': config['name'],
            'projectId': record.parent_id,
            'configuration': deepcopy(config),
            'revision': revision,
            'environmentVersion': state['activeVersion'],
            'connectors': connections,
            'projectFiles': files,
            'output': output,
            'status': 'queued',
            'error': None,
            'result': None,
            'logs': '',
        },
        identifier,
    )


def summary(record):
    return {
        key: value
        for key, value in record.data.items()
        if key not in {'code', 'connections', 'files', 'source', 'lastTemplate'}
    }


def run_summary(record):
    return {
        key: record.data.get(key)
        for key in (
            'id',
            'name',
            'revision',
            'environmentVersion',
            'status',
            'error',
            'createdAt',
            'startedAt',
            'finishedAt',
        )
    }
