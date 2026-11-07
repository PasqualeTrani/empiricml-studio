"""One installation lane; candidates publish only after validation and confirmation."""

import os
import shutil
import time
from pathlib import Path
from uuid import uuid4

from studio.db import session, update
from studio.project_environments import environment
from studio.records import records

from studio_jupyter import containers
from studio_jupyter.environment_cleanup import (
    cleanup_deleted_resources,
    cleanup_versions,
)
from studio_jupyter.runtime_files import read_json


def reconcile():
    with session() as db:
        for project in records(db, 'project'):
            record = environment(db, project.id)
            active = record.data['activeVersion']
            if (
                active
                and not (
                    Path('/environments') / project.id / active / 'bin/python'
                ).exists()
            ):
                update(
                    record,
                    activeVersion=None,
                    packages=[],
                    operation={
                        'id': uuid4().hex,
                        'kind': 'prepare',
                        'status': 'queued',
                        'error': None,
                        'requestedPackages': record.data['requestedPackages'],
                    },
                )
        return [record.data for record in records(db, 'project-environment')]


def record_operation(project, operation, **changes):
    with session() as db:
        record = environment(db, project)
        if record.data['operation']['id'] != operation['id']:
            raise RuntimeError('Environment operation changed')
        update(record, operation={**record.data['operation'], **changes})


def prepare(state):
    project, operation = state['projectId'], state['operation']
    version = uuid4().hex
    prefix = f'/environments/{project}/{version}'
    record_operation(project, operation, status='running', candidate=version)
    container = None
    try:
        Path(prefix).parent.mkdir(parents=True, exist_ok=True)
        minimum = int(os.environ.get('STUDIO_ENVIRONMENT_MIN_FREE_BYTES', '3221225472'))
        if shutil.disk_usage(Path(prefix).parent).free < minimum:
            raise RuntimeError(
                'Insufficient disk space to prepare a candidate environment'
            )
        containers.writable_directory(prefix)
        volumes = containers.mounts()
        package_specs = operation.get('requestedPackages', [])
        command = [
            '/opt/conda/bin/python',
            '/opt/studio/install_environment.py',
            prefix,
            *package_specs,
        ]
        mount = containers.volume_mount(
            volumes['/environments'], prefix, f'{project}/{version}', False
        )
        if package_specs:
            download_wheels(project, prefix, package_specs, mount)
        container = containers.run(
            'installer',
            project,
            command,
            {
                'mounts': [mount],
                'environment': {
                    'HOME': '/work',
                    'CONDA_PKGS_DIRS': '/opt/conda/pkgs',
                    'PIP_CACHE_DIR': '/tmp/pip-cache',
                },
            },
        )
        deadline = time.monotonic() + int(
            os.environ.get('STUDIO_INSTALL_TIMEOUT', '1200')
        )
        while time.monotonic() < deadline:
            cleanup_deleted_resources()
            container.reload()
            if container.status != 'running':
                break
            time.sleep(1)
        else:
            container.kill()
            raise RuntimeError('Environment installation exceeded its time budget')
        if container.attrs['State']['ExitCode']:
            raise RuntimeError(container.logs(tail=40).decode(errors='replace')[-6000:])
        packages = read_json(Path(prefix) / 'studio-packages.json', [])
        if not isinstance(packages, list) or not all(
            isinstance(item, dict)
            and isinstance(item.get('name'), str)
            and isinstance(item.get('version'), str)
            for item in packages
        ):
            raise ValueError('Invalid package inventory')
        record_operation(
            project,
            operation,
            status='awaiting-confirmation' if state['activeVersion'] else 'approved',
            packages=packages,
        )
    except Exception as error:
        record_operation(project, operation, status='failed', error=str(error))
        shutil.rmtree(prefix, ignore_errors=True)
    finally:
        if container:
            container.remove(force=True)


def download_wheels(project, prefix, package_specs, mount):
    container = containers.run(
        'downloader',
        project,
        [
            '/opt/base/bin/python',
            '-m',
            'pip',
            'download',
            '--only-binary=:all:',
            '--dest',
            prefix + '/wheels',
            '--constraint',
            '/opt/studio/base-requirements.txt',
            *package_specs,
        ],
        {
            'mounts': [mount],
            'environment': {'HOME': '/work', 'PIP_CACHE_DIR': '/tmp/pip-cache'},
            'network': 'host',
        },
    )
    try:
        result = container.wait(
            timeout=int(os.environ.get('STUDIO_INSTALL_TIMEOUT', '1200'))
        )
        if result['StatusCode']:
            raise RuntimeError(container.logs(tail=40).decode(errors='replace')[-6000:])
    finally:
        container.remove(force=True)


def activate(state):
    project, operation = state['projectId'], state['operation']
    containers.stop_project(project)
    with session() as db:
        record = environment(db, project)
        if (
            record.data['operation']['id'] != operation['id']
            or record.data['operation']['status'] != 'approved'
        ):
            return
        previous = record.data['activeVersion']
        update(
            record,
            activeVersion=operation['candidate'],
            pythonVersion='3.12',
            packages=operation['packages'],
            requestedPackages=operation.get('requestedPackages', []),
            operation={**operation, 'status': 'completed'},
        )
    if previous and previous != operation['candidate']:
        shutil.rmtree(Path('/environments') / project / previous, ignore_errors=True)


def recover():
    for container in containers.owned_notebook_containers():
        container.remove(force=True)
    for state in reconcile():
        if state['operation']['status'] == 'running':
            record_operation(
                state['projectId'],
                state['operation'],
                status='failed',
                error='Installation interrupted by service restart; retry from the environment panel',
            )


def work(stop):
    recover()
    while not stop.is_set():
        cleanup_deleted_resources()
        try:
            for state in reconcile():
                cleanup_versions(state)
                status = state['operation']['status']
                if status == 'queued':
                    prepare(state)
                elif status == 'approved':
                    activate(state)
                elif status == 'cancelled' and state['operation'].get('candidate'):
                    candidate = (
                        Path('/environments')
                        / state['projectId']
                        / state['operation']['candidate']
                    )
                    shutil.rmtree(candidate, ignore_errors=True)
            (Path('/runtime') / 'environment.heartbeat').touch()
        except Exception:
            import logging

            logging.exception('Environment reconciliation failed')
        stop.wait(2)
