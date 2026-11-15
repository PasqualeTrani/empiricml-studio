"""Detach producers and outputs while retaining immutable version provenance."""

from fastapi import HTTPException
from studio.datascripts.storage import ACTIVE
from studio.db import update
from studio.records import records


def protect_and_detach(db, children):
    deleting = {r.id for r in children}
    for script in records(db, 'datascript'):
        if (
            script.id not in deleting
            and (
                set(script.data['connections'].values())
                | set(script.data['files'].values())
            )
            & deleting
        ):
            raise HTTPException(
                409, f'Resource is referenced by Datascript {script.data["name"]}'
            )
        if script.data.get('outputDatasetId') in deleting:
            update(script, outputDatasetId=None)
    protect_runs(db, deleting)
    for dataset in records(db, 'project-dataset'):
        source = dataset.data.get('source', {})
        if dataset.id not in deleting and source.get('datascriptId') in deleting:
            update(dataset, origin='independent', source={})


def protect_runs(db, deleting):
    for run in records(db, 'datascript-run'):
        if run.data['status'] in ACTIVE and run.id not in deleting:
            references = {c['id'] for c in run.data['connectors'].values()}
            references.update(f['id'] for f in run.data['projectFiles'].values())
            references.add(run.data['output']['projectDatasetId'])
            if references & deleting:
                raise HTTPException(
                    409, 'Resource is referenced by an active Datascript run'
                )
