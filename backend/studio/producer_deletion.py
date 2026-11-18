"""Detach producer outputs and release dependent schedules in the caller transaction."""

from studio.db import update
from studio.records import records


def detach_outputs(db, deleting):
    from studio.dataset_settings import settings

    for dataset in records(db, 'project-dataset'):
        source = dataset.data.get('source', {})
        if dataset.id in deleting or not (
            {source.get('etlId'), source.get('datascriptId')} & deleting
        ):
            continue
        for pipeline in records(db, 'trained-pipeline'):
            if (
                pipeline.id not in deleting
                and pipeline.data.get('projectDatasetId') == dataset.id
                and (pipeline.data.get('cron') or pipeline.data.get('nextRunAt'))
            ):
                update(
                    pipeline,
                    cron=None,
                    nextRunAt=None,
                    revision=pipeline.data.get('revision', 1) + 1,
                )
        update(
            dataset,
            origin='independent',
            source={},
            datasetSettings={**settings(dataset.data), 'cron': None},
            nextRunAt=None,
            scheduleOwnerId=None,
            scheduleOwnerName=None,
            revision=dataset.data.get('revision', 1) + 1,
        )
