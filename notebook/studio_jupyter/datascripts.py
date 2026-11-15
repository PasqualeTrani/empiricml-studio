"""Dedicated Datascript lane with private job mounts and public HTTP(S) egress."""

import json
import logging
import shutil
import time
from pathlib import Path

from studio.db import DATA_DIR

from studio_jupyter import containers
from studio_jupyter.etl_runner import (
    caller_stopped,
    cleanup_abandoned,
    publish,
    read_result,
    wait_for_exit,
)

logger = logging.getLogger(__name__)


def network_for(directory):
    # An isolated internal bridge has no host gateway address and no external route.
    return containers.client().networks.create(
        f'{containers.instance()}-datascript-{directory.name}',
        driver='bridge',
        internal=True,
        options={'com.docker.network.bridge.gateway_mode_ipv4': 'isolated'},
        labels={
            containers.LABEL: containers.instance(),
            f'{containers.LABEL}.role': 'datascript',
        },
    )


def launch_proxy(directory, request):
    relative = str(directory.relative_to(DATA_DIR))
    containers.writable_directory(directory / 'channel')
    proxy = containers.run(
        'datascript-proxy',
        request['projectId'],
        ['/opt/base/bin/python', '-m', 'studio_datascript.proxy'],
        {
            'mounts': [
                containers.volume_mount(
                    containers.mounts()['/data'],
                    '/channel',
                    relative + '/channel',
                    False,
                )
            ],
            # Only this credential-free trusted proxy can use the host transport.
            # The script has no route to host or external services.
            'network': 'host',
            'environment': {'PYTHONPATH': '/opt/studio'},
        },
    )
    return proxy, 'http://127.0.0.1:8080'


def wait_for_proxy(directory, proxy, stop):
    deadline = time.monotonic() + 10
    while not (directory / 'channel' / 'egress.sock').exists():
        proxy.reload()
        if proxy.status != 'running' or caller_stopped(directory, stop):
            raise RuntimeError('External connection proxy could not start')
        if time.monotonic() >= deadline:
            raise TimeoutError('External connection proxy startup timed out')
        stop.wait(0.05)


def launch(directory, request, network, proxy_url):
    volumes = containers.mounts()
    project, version = request['projectId'], request['environmentVersion']
    prefix = f'/environments/{project}/{version}'
    if not (Path(prefix) / 'bin/python').is_file():
        raise ValueError('Requested Python environment is unavailable')
    relative = str(directory.relative_to(DATA_DIR))
    return containers.run(
        'datascript',
        project,
        [prefix + '/bin/python', '-m', 'studio_datascript.runner'],
        {
            'budget': 'STUDIO_DATASCRIPT',
            'default_cpus': '1',
            'network': network.name,
            'mounts': [
                containers.volume_mount(
                    volumes['/environments'], prefix, f'{project}/{version}'
                ),
                containers.volume_mount(
                    volumes['/data'], '/inputs', relative + '/inputs'
                ),
                containers.volume_mount(
                    volumes['/data'], '/channel', relative + '/channel'
                ),
                containers.volume_mount(
                    volumes['/data'], '/result', relative + '/output', False
                ),
            ],
            'environment': {
                'PYTHONPATH': '/opt/studio',
                'HOME': '/work',
                'PYTHONDONTWRITEBYTECODE': '1',
                'POLARS_MAX_THREADS': '2',
                'OMP_NUM_THREADS': '1',
                'OPENBLAS_NUM_THREADS': '1',
                'HTTP_PROXY': proxy_url,
                'HTTPS_PROXY': proxy_url,
                'http_proxy': proxy_url,
                'https_proxy': proxy_url,
                'NO_PROXY': '',
                'no_proxy': '',
            },
        },
    )


def run_request(directory, stop):
    request = json.loads((directory / 'running.json').read_text())
    container = proxy = network = None
    try:
        if time.time() >= request['expires'] or caller_stopped(directory, stop):
            raise TimeoutError('Datascript request expired')
        network = network_for(directory)
        proxy, url = launch_proxy(directory, request)
        wait_for_proxy(directory, proxy, stop)
        container = launch(directory, request, network, url)
        from studio.project_datasets import record_start

        container.reload()
        record_start(request['jobId'], container.attrs['State']['StartedAt'])
        wait_for_exit(container, directory, request['expires'], stop)
        result = read_result(directory)
    except Exception as error:
        result = {'error': str(error), 'interrupted': caller_stopped(directory, stop)}
    finally:
        for resource in (container, proxy):
            if resource is not None:
                resource.remove(force=True)
        if network is not None:
            network.remove()
    if (directory / 'cancel').exists():
        shutil.rmtree(directory, ignore_errors=True)
    else:
        publish(directory, result)


def recover(root):
    for role in ('datascript', 'datascript-proxy'):
        for container in containers.owned_containers(role=role):
            container.remove(force=True)
    for network in containers.client().networks.list(
        filters={
            'label': [
                f'{containers.LABEL}={containers.instance()}',
                f'{containers.LABEL}.role=datascript',
            ]
        }
    ):
        network.remove()
    for running in root.glob('*/running.json'):
        if not (running.parent / 'response.json').exists():
            publish(
                running.parent,
                {
                    'error': 'Datascript manager restarted; run again manually',
                    'interrupted': True,
                },
            )


def work(stop):
    root = DATA_DIR / 'datascript-isolation'
    root.mkdir(parents=True, exist_ok=True)
    recover(root)
    while not stop.is_set():
        process_pending(root, stop)
        for cancelled in root.glob('*/cancel'):
            if (cancelled.parent / 'response.json').exists():
                shutil.rmtree(cancelled.parent, ignore_errors=True)
        cleanup_abandoned(root)
        stop.wait(0.1)


def process_pending(root, stop):
    for ready in sorted(root.glob('*/ready.json'), key=lambda p: p.stat().st_mtime):
        if stop.is_set():
            break
        try:
            ready.replace(ready.with_name('running.json'))
            run_request(ready.parent, stop)
        except Exception:
            logger.exception('Datascript manager request failed')
            publish(ready.parent, {'error': 'Datascript manager request failed'})
