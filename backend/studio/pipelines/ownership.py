"""Exclusive dataset scheduling and controlled partition generation transitions."""

from copy import deepcopy
from uuid import uuid4

from fastapi import HTTPException
from studio.dataset_generations import current_partitions
from studio.dataset_settings import settings
from studio.db import update
from studio.records import records, require


def producer_jobs(db, dataset):
    source = dataset.data['source']
    kind = 'datascript-run' if dataset.data['origin'] == 'datascript' else 'etl-run'
    producer = source.get('datascriptId') or source.get('etlId')
    return records(db, kind, producer) if producer else []


def release(db, pipeline):
    dataset = require(db, pipeline.data['projectDatasetId'], 'project-dataset')
    if dataset.data.get('scheduleOwnerId') == pipeline.id:
        update(
            dataset,
            scheduleOwnerId=None,
            scheduleOwnerName=None,
            datasetSettings={**settings(dataset.data), 'cron': None},
            nextRunAt=None,
            revision=dataset.data.get('revision', 1) + 1,
        )


def acquire(db, pipeline, dataset, granularity):
    owner = dataset.data.get('scheduleOwnerId')
    if owner and owner != pipeline.id:
        raise HTTPException(
            409, 'Dataset schedule is already managed by another pipeline'
        )
    if dataset.data['origin'] not in {'datascript', 'etl'}:
        raise ValueError('Scheduled training requires a dataset producer')
    previous = settings(dataset.data)
    structural = (
        previous['partitionMode'] != 'time' or previous['granularity'] != granularity
    )
    if structural:
        if any(
            j.data['status'] in {'queued', 'running'}
            for j in producer_jobs(db, dataset)
        ):
            raise HTTPException(
                409, 'Wait for the active producer before changing partitions'
            )
        archives = deepcopy(dataset.data.get('archivedGenerations', []))
        manifest = current_partitions(db, dataset.data)
        if manifest:
            archives.append(
                {
                    'id': dataset.data.get('generationId') or uuid4().hex,
                    'settings': previous,
                    'partitions': manifest,
                }
            )
        update(
            dataset,
            archivedGenerations=archives,
            partitions=[],
            generationId=uuid4().hex,
        )
    update(
        dataset,
        scheduleOwnerId=pipeline.id,
        scheduleOwnerName=pipeline.data['name'],
        datasetSettings={
            'partitionMode': 'time',
            'granularity': granularity,
            'cron': None,
        },
        nextRunAt=None,
        revision=dataset.data.get('revision', 1) + 1,
    )
