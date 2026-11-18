"""Record deletion and artifact cleanup within the caller's transaction."""

from fastapi import HTTPException
from sqlalchemy import select
from studio.artifacts import remove_artifacts
from studio.dashboard.storage import protect as protect_dashboards
from studio.db import Record, update
from studio.etl_deletion import cleanup_etl_artifacts, protect_etl_dependencies
from studio.native_lab import forget_experiment
from studio.records import records, require


def descendants(db, identifier):
    result = [require(db, identifier)]
    for record in list(db.scalars(select(Record))):
        if record.parent_id == identifier:
            result.extend(descendants(db, record.id))
    return result


def delete_record(db, identifier):
    record = require(db, identifier)
    children = descendants(db, identifier)
    include_producers(db, record, children)
    if any(r.data.get('status') in {'waiting', 'queued', 'running'} for r in children):
        raise HTTPException(409, 'Deletion blocked while jobs are active')
    if record.kind == 'dataset' and any(
        identifier in {r.data['datasetId'], r.data.get('testDatasetId')}
        for r in records(db, 'laboratory')
    ):
        raise HTTPException(409, 'Dataset is referenced by an immutable laboratory')
    from studio.pipelines.deletion import protect as protect_pipelines

    protect_pipelines(db, children)
    protect_dashboards(db, children)
    from studio.datascripts.deletion import protect_and_detach

    protect_and_detach(db, children)
    protect_etl_dependencies(db, children)
    protect_active_selection(db, record)
    if record.kind == 'experiment':
        lab = require(db, record.parent_id, 'laboratory')
        if any(
            r.data['status'] in {'queued', 'running'}
            for kind in (
                'experiment',
                'feature-selection',
                'feature-importance',
                'test-evaluation',
            )
            for r in records(db, kind, lab.id)
        ):
            raise HTTPException(409, 'Laboratory has active jobs')
        if record.data.get('nativeExperimentId') is not None:
            update(lab, **forget_experiment(lab.data, record.data))
        if lab.data.get('bestExperimentId') == record.id:
            update(
                lab,
                bestExperimentId=None,
                bestRevision=lab.data.get('bestRevision', 0) + 1,
            )
    for child in reversed(children):
        if child.kind == 'laboratory':
            remove_artifacts(child.id)
        elif child.kind == 'experiment':
            remove_artifacts(f'{child.parent_id}/{child.id}')
        from studio.project_files import cleanup_after_commit

        cleanup_after_commit(db, child)
        cleanup_python_notebook(child)
        cleanup_etl_artifacts(child, db)
        db.delete(child)


def protect_active_selection(db, record):
    selection_id = record.data.get('selection', {}).get('id')
    selection = db.get(Record, selection_id) if selection_id else None
    if selection and selection.data['status'] in {'queued', 'running'}:
        raise HTTPException(409, 'Experiment belongs to an active feature selection')


def cleanup_python_notebook(record):
    if record.kind in {'python-notebook', 'project'}:
        import shutil

        from studio.db import DATA_DIR

        directory = DATA_DIR / 'python-notebooks'
        directory /= record.id if record.kind == 'project' else record.parent_id
        if record.kind == 'python-notebook':
            directory /= record.id
        shutil.rmtree(directory, ignore_errors=True)


def include_producers(db, record, children):
    if record.kind == 'etl' and record.data.get('outputDatasetId'):
        output = require(db, record.data['outputDatasetId'])
        if not output.data.get('currentVersionId'):
            children.extend(descendants(db, output.id))
    if record.kind == 'project-dataset' and record.data['source'].get('datascriptId'):
        children.extend(descendants(db, record.data['source']['datascriptId']))
