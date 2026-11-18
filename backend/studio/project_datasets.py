"""Project datasets own immutable versions produced by Datascripts and ETLs."""

import os
from copy import deepcopy
from datetime import datetime, timezone
from hashlib import sha256
from uuid import uuid4

from fastapi import HTTPException
from studio.dataset_generations import partitions as all_partitions
from studio.dataset_paths import dataset_path
from studio.dataset_settings import DatasetSettings, next_run, settings
from studio.dataset_storage import (
    reconcile as reconcile,
)
from studio.dataset_storage import (
    record_start as record_start,
)
from studio.dataset_storage import (
    recover_storage as recover_storage,
)
from studio.dataset_storage import (
    tree_root as tree_root,
)
from studio.db import DATA_DIR, Record, insert, insert_record, now, update
from studio.records import records, require


def validate_source(db, project_id, source):
    from studio.connector_sql import validate_query
    from studio.etl_schemas import FileExtract, SqlExtract

    connector = require(db, source.get('connectorId'), 'connector')
    if connector.parent_id != project_id:
        raise ValueError('Connector belongs to another project')
    params = {key: value for key, value in source.items() if key != 'connectorId'}
    if connector.data['kind'] == 's3':
        FileExtract(**params)
    else:
        request = SqlExtract(**params)
        validate_query(
            request.query, connector.data['kind'], connector.data['configuration']
        )
    return connector


def output_snapshot(db, dataset):
    from studio.etls import filename

    project = require(db, dataset['projectId'], 'project').data
    project_key = (
        project.get('storageKey')
        or filename(project['name']).removesuffix('-data.parquet') + '-' + project['id']
    )
    dataset_key = (
        dataset.get('storageKey')
        or filename(dataset['name']).removesuffix('-data.parquet') + '-' + dataset['id']
    )
    if not project.get('storageKey'):
        update(require(db, project['id']), storageKey=project_key)
    update(require(db, dataset['id']), storageKey=dataset_key)
    version_id = uuid4().hex
    return {
        'projectDatasetId': dataset['id'],
        'versionId': version_id,
        'name': filename(dataset['name']),
        'path': f'projects/{project_key}/.dataset-snapshots/{dataset_key}/{version_id}/data.parquet',
    }


def dataset_summary(db, record):
    current = record.data.get('currentVersionId')
    jobs = []
    if record.data['origin'] == 'datascript':
        jobs = sorted(
            records(db, 'datascript-run', record.data['source']['datascriptId']),
            key=lambda r: r.data['createdAt'],
        )
    if record.data['origin'] == 'etl':
        jobs = sorted(
            records(db, 'etl-run', record.data['source']['etlId']),
            key=lambda r: r.data['createdAt'],
        )
    return {
        **record.data,
        'datasetSettings': settings(record.data),
        'revision': record.data.get('revision', 1),
        'sizeBytes': sum(p['sizeBytes'] for p in all_partitions(record.data)),
        'dataUpdatedAt': record.data.get('dataUpdatedAt'),
        'currentVersion': version_summary(require(db, current, 'dataset'))
        if current
        else None,
        'operation': {k: jobs[-1].data.get(k) for k in ['id', 'status', 'error']}
        if jobs
        else None,
    }


def version_summary(record):
    return {**record.data, 'preview': record.data.get('preview', [])[:5]}


def create_output(db, producer, origin, configuration=None):
    dataset = insert(
        db,
        'project-dataset',
        {
            'name': producer.data['name'],
            'description': producer.data.get('description', ''),
            'projectId': producer.parent_id,
            'origin': origin,
            'source': {
                'datascriptId' if origin == 'datascript' else 'etlId': producer.id
            },
            'currentVersionId': None,
            'partitions': [],
            'revision': 1,
            'datasetSettings': configuration or DatasetSettings().model_dump(),
            'dataUpdatedAt': None,
        },
        producer.parent_id,
    )
    db.flush()
    update(producer, outputDatasetId=dataset['id'])
    configure(db, require(db, dataset['id']), dataset['datasetSettings'])
    return dataset['id']


def configure(db, record, configuration):
    values = DatasetSettings(**configuration).model_dump()
    previous = settings(record.data)
    if record.data['origin'] == 'independent' and values != previous:
        raise ValueError('Independent datasets cannot schedule or configure generation')
    if record.data.get('scheduleOwnerId') and values != previous:
        raise HTTPException(409, 'Schedule and partitions are managed by a pipeline')
    structural_change = any(
        values[k] != previous[k] for k in ('partitionMode', 'granularity')
    )
    if structural_change and record.data.get('currentVersionId'):
        raise HTTPException(
            409,
            'Partition mode and granularity are locked after the first successful generation',
        )
    if structural_change:
        producer = next(iter(record.data['source'].values()))
        kind = 'datascript-run' if record.data['origin'] == 'datascript' else 'etl-run'
        if any(
            r.data['status'] in {'queued', 'running'}
            for r in records(db, kind, producer)
        ):
            raise HTTPException(
                409, 'Wait for the active generation before changing partitions'
            )
    due = record.data.get('nextRunAt')
    if values['cron'] != previous['cron'] or (values['cron'] and not due):
        due = next_run(values['cron']) if values['cron'] else None
    update(
        record,
        datasetSettings=values,
        nextRunAt=due,
        revision=record.data.get('revision', 0) + 1,
    )


def logical_path(configuration, partitions, started):
    mode = configuration['partitionMode']
    if mode == 'none':
        return 'data.parquet'
    if mode == 'version':
        version = (
            max(
                (int(p['logicalPath'].split('/')[0][1:]) for p in partitions), default=0
            )
            + 1
        )
        return f'v{version}/data.parquet'
    moment = datetime.fromisoformat(started)
    if moment.tzinfo is None:
        raise ValueError('Producer start must be timezone-aware')
    formats = {
        'year': '%Y',
        'month': '%Y/%m',
        'day': '%Y/%m/%d',
        'hour': '%Y/%m/%d/%H',
        'minute': '%Y/%m/%d/%H/%M',
    }
    return (
        moment.astimezone(timezone.utc).strftime(formats[configuration['granularity']])
        + '/data.parquet'
    )


def ordered(partitions):
    def key(partition):
        path = partition['logicalPath']
        return (0, int(path.split('/')[0][1:])) if path.startswith('v') else (1, path)

    return sorted(partitions, key=key)


def publish(db, job, result):
    """The caller commits this manifest together with job completion."""
    record = require(db, job['output']['projectDatasetId'], 'project-dataset')
    partitions = record.data.get('partitions', [])
    persisted = require(db, job['id']).data
    logical = logical_path(
        settings(record.data),
        partitions,
        persisted.get('producerStartedAt') or persisted['startedAt'],
    )
    previous = next((p for p in partitions if p['logicalPath'] == logical), None)
    stamp = now()
    result = insert_record(
        db,
        Record(
            id=job['output']['versionId'],
            kind='dataset',
            parent_id=record.id,
            data=result,
        ),
    )
    entry = {
        'versionId': result['id'],
        'path': result['path'],
        'logicalPath': logical,
        'createdAt': previous['createdAt'] if previous else stamp,
        'updatedAt': stamp,
        'sizeBytes': dataset_path(result).stat().st_size,
        'rows': result['rows'],
    }
    partitions = ordered(
        [p for p in partitions if p['logicalPath'] != logical] + [entry]
    )
    update(
        record,
        partitions=partitions,
        currentVersionId=partitions[-1]['versionId'],
        dataUpdatedAt=stamp,
        revision=record.data.get('revision', 1) + 1,
    )
    return result


def snapshot(db, project_id, selection):
    import polars as pl
    from studio.serialization import json_safe

    dataset = require(db, selection.projectDatasetId, 'project-dataset')
    if dataset.parent_id != project_id:
        raise ValueError('Dataset belongs to another project')
    partitions = all_partitions(dataset.data)
    if not partitions:
        current = dataset.data.get('currentVersionId')
        if current:
            return deepcopy(require(db, current, 'dataset').data)
        raise ValueError('Dataset has no ready partition')
    if selection.readMode == 'latest':
        return deepcopy(require(db, partitions[-1]['versionId'], 'dataset').data)
    versions = [require(db, p['versionId'], 'dataset').data for p in partitions]
    identifier = sha256((':'.join(v['id'] for v in versions)).encode()).hexdigest()
    existing = db.get(Record, identifier)
    if existing:
        return deepcopy(existing.data)
    first = versions[0]
    incompatible = [
        p['logicalPath']
        for p, v in zip(partitions, versions)
        if v['columns'] != first['columns']
    ]
    if incompatible:
        raise ValueError(
            f'Incompatible partition schemas: {partitions[0]["logicalPath"]}, {", ".join(incompatible)}'
        )
    # A single immutable concatenation also supports native readers and isolated
    # containers that accept exactly one file. Never coerce or deduplicate rows.
    path = dataset_path(first).parent.parent / identifier / 'data.parquet'
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.partial')
    frame = pl.concat(
        [pl.scan_parquet(dataset_path(v)) for v in versions], how='vertical'
    )
    frame.sink_parquet(temporary)
    with temporary.open('rb') as handle:
        os.fsync(handle.fileno())
    temporary.replace(path)
    return insert_record(
        db,
        Record(
            id=identifier,
            kind='dataset',
            parent_id=dataset.id,
            data={
                **{
                    k: v
                    for k, v in first.items()
                    if k not in {'id', 'createdAt', 'updatedAt'}
                },
                'path': str(path.relative_to(DATA_DIR)),
                'rows': sum(v['rows'] for v in versions),
                'readMode': 'all',
                'files': deepcopy(partitions),
                'preview': json_safe(pl.read_parquet(path, n_rows=5).to_dicts()),
            },
        ),
    )


def preview(db, record, version_id=None):
    import polars as pl

    partitions = all_partitions(record.data)
    if not partitions:
        if version_id:
            raise HTTPException(404, 'Current dataset partition not found')
        return None
    partition = (
        next((p for p in partitions if p['versionId'] == version_id), None)
        if version_id
        else partitions[-1]
    )
    if partition is None:
        raise HTTPException(404, 'Current dataset partition not found')
    version = require(db, partition['versionId'], 'dataset').data
    from studio.serialization import json_safe

    return {
        **partition,
        'columns': version['columns'],
        'rows': json_safe(pl.read_parquet(dataset_path(version), n_rows=5).to_dicts()),
    }
