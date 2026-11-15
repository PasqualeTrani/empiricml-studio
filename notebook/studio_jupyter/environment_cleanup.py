"""Remove only retired prefixes and deleted resources owned by this instance."""

import shutil
from pathlib import Path

from studio.db import session
from studio.records import records

from studio_jupyter import containers


def cleanup_versions(state):
    directory = Path('/environments') / state['projectId']
    keep = {state['activeVersion']}
    with session() as db:
        keep.update(
            run.data['environmentVersion']
            for run in records(db, 'datascript-run')
            if run.data['projectId'] == state['projectId']
            and run.data['status'] in {'queued', 'running'}
        )
    operation = state['operation']
    if operation['status'] not in {'cancelled', 'failed'}:
        keep.add(operation.get('candidate'))
    if directory.exists():
        for prefix in directory.iterdir():
            if prefix.is_dir() and prefix.name not in keep:
                shutil.rmtree(prefix)


def cleanup_deleted_resources():
    with session() as db:
        project_ids = {record.id for record in records(db, 'project')}
        notebook_ids = {record.id for record in records(db, 'python-notebook')}
    for container in containers.owned_notebook_containers():
        labels = container.labels
        if labels.get(f'{containers.LABEL}.project') not in project_ids or (
            labels.get(f'{containers.LABEL}.role') == 'kernel'
            and labels.get(f'{containers.LABEL}.notebook') not in notebook_ids
        ):
            container.remove(force=True)
    for path in Path('/environments').iterdir():
        if path.is_dir() and path.name not in project_ids:
            shutil.rmtree(path)
