"""Independent resource copies published in the same transaction as their files."""

import os
import shutil
from copy import deepcopy
from pathlib import Path

from fastapi import APIRouter
from sqlalchemy import event, text
from studio.dataset_generations import legacy_partition
from studio.dataset_generations import partitions as all_partitions
from studio.dataset_paths import dataset_path
from studio.dataset_settings import settings
from studio.db import Record, insert, insert_record, session, update
from studio.project_datasets import dataset_summary, output_snapshot
from studio.project_files import file_path
from studio.records import records, require

router = APIRouter(prefix='/api/v1')


def copy_name(db, record, field='name', limit=200):
    names = {r.data[field] for r in records(db, record.kind, record.parent_id)}
    base = record.data[field][: limit - 20] + ' Copia'
    candidate = base
    number = 2
    while candidate in names:
        candidate = f'{base} {number}'
        number += 1
    return candidate


def copy_file(db, source, destination):
    """Register cleanup before touching disk, including failed and partial writes."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    event.listen(
        db, 'after_rollback', lambda _: destination.unlink(missing_ok=True), once=True
    )
    with source.open('rb') as incoming, destination.open('xb') as outgoing:
        shutil.copyfileobj(incoming, outgoing)
        outgoing.flush()
        os.fsync(outgoing.fileno())


def copy_producer(db, original, configuration):
    from studio.datascripts.storage import DatascriptInput, save
    from studio.etl_schemas import EtlInput
    from studio.etls import save_etl

    values = {
        **deepcopy(original.data),
        'name': copy_name(db, original),
        'datasetSettings': configuration,
    }
    if original.kind == 'datascript':
        body = DatascriptInput(
            **{k: values[k] for k in DatascriptInput.model_fields if k in values}
        )
        return save(db, original.parent_id, body)
    body = EtlInput(**{k: values[k] for k in EtlInput.model_fields if k in values})
    return save_etl(db, original.parent_id, body)


def duplicate_dataset(db, original):
    name = copy_name(db, original)
    configuration = {**settings(original.data), 'cron': None}
    origin = original.data['origin']
    if origin in {'datascript', 'etl'}:
        producer_id = original.data['source'][
            'datascriptId' if origin == 'datascript' else 'etlId'
        ]
        producer = require(db, producer_id, origin)
        if producer.parent_id != original.parent_id:
            raise ValueError('Producer belongs to another project')
        copied_producer = copy_producer(db, producer, configuration)
        copied = require(db, copied_producer['outputDatasetId'])
    else:
        data = insert(
            db,
            'project-dataset',
            {
                'projectId': original.parent_id,
                'origin': 'independent',
                'source': {},
                'partitions': [],
                'currentVersionId': None,
                'revision': 1,
            },
            original.parent_id,
        )
        db.flush()
        copied = require(db, data['id'])
    update(
        copied,
        name=name,
        description=original.data.get('description', ''),
        datasetSettings=configuration,
        nextRunAt=None,
        dataUpdatedAt=original.data.get('dataUpdatedAt'),
    )
    partitions = []
    for partition in published_partitions(db, original):
        version = require(db, partition['versionId'], 'dataset')
        if version.parent_id != original.id:
            raise ValueError('Partition belongs to another dataset')
        target = output_snapshot(db, copied.data)
        copy_file(db, dataset_path(version.data), dataset_path(target))
        values = {**deepcopy(version.data), **target, 'projectDatasetId': copied.id}
        # A copy has no operational job or source-version relationship.
        for key in ('jobId', 'files', 'inputVersions'):
            values.pop(key, None)
        inserted = insert_record(
            db,
            Record(
                id=target['versionId'], kind='dataset', parent_id=copied.id, data=values
            ),
        )
        partitions.append(
            {**partition, 'versionId': inserted['id'], 'path': target['path']}
        )
    update(
        copied,
        partitions=[p for p in partitions if not p.get('generationId')],
        archivedGenerations=[
            {
                **g,
                'partitions': [
                    {**p, 'logicalPath': p['logicalPath'].split('/', 2)[2]}
                    for p in partitions
                    if p.get('generationId') == g['id']
                ],
            }
            for g in original.data.get('archivedGenerations', [])
        ],
        currentVersionId=partitions[-1]['versionId'] if partitions else None,
    )
    return dataset_summary(db, copied)


@router.post('/project-datasets/{identifier}/copies', status_code=201)
def dataset_copy(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        return duplicate_dataset(db, require(db, identifier, 'project-dataset'))


@router.post('/etls/{identifier}/copies', status_code=201)
def etl_copy(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        original = require(db, identifier, 'etl')
        output = require(db, original.data['outputDatasetId'], 'project-dataset')
        return copy_producer(db, original, {**settings(output.data), 'cron': None})


@router.post('/files/{identifier}/copies', status_code=201)
def attachment_copy(identifier: str):
    with session() as db:
        db.execute(text('BEGIN IMMEDIATE'))
        original = require(db, identifier, 'project-file')
        # Preserve the extension used by Datascript format detection.
        suffix = Path(original.data['name']).suffix
        stem = (
            original.data['name'][: -len(suffix)] if suffix else original.data['name']
        )
        names = {
            r.data['name'] for r in records(db, 'project-file', original.parent_id)
        }
        base = stem[:200] + ' Copia'
        name = base + suffix
        number = 2
        while name in names:
            name = f'{base} {number}{suffix}'
            number += 1
        copied = insert(
            db,
            'project-file',
            {
                'projectId': original.parent_id,
                'name': name,
                'size': original.data['size'],
            },
            original.parent_id,
        )
        copy_file(db, file_path(original.id), file_path(copied['id']))
        return copied


def published_partitions(db, record):
    partitions = all_partitions(record.data)
    if partitions or not record.data.get('currentVersionId'):
        return partitions
    # Historical independent resources may predate manifests.
    return [legacy_partition(db, record.data)]
