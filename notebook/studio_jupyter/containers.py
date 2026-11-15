"""The only integration allowed to access the Docker control socket."""

import os
from pathlib import Path

from docker.errors import NotFound

import docker

LABEL = 'com.empiricml.notebooks'


def client():
    return docker.from_env()


def instance():
    return os.environ['STUDIO_NOTEBOOK_INSTANCE']


def mounts():
    own = client().containers.get(os.environ['STUDIO_MANAGER_CONTAINER'])
    return {
        item['Destination']: item['Name']
        for item in own.attrs['Mounts']
        if item['Type'] == 'volume'
    }


def volume_mount(source, target, subpath, read_only=True):
    # Docker's volume subpath prevents another project's files from entering the container.
    return {
        'Type': 'volume',
        'Source': source,
        'Target': target,
        'ReadOnly': read_only,
        'VolumeOptions': {'Subpath': subpath, 'NoCopy': True},
    }


def owned_containers(project=None, role=None):
    labels = [f'{LABEL}={instance()}']
    if project:
        labels.append(f'{LABEL}.project={project}')
    if role:
        labels.append(f'{LABEL}.role={role}')
    connection = client()
    result = []
    for item in connection.api.containers(all=True, filters={'label': labels}):
        try:
            result.append(connection.containers.get(item['Id']))
        except NotFound:
            # Fast-finishing jobs may be removed after the list response.
            continue
    return result


def owned_notebook_containers():
    return [
        container
        for container in owned_containers()
        if container.labels.get(f'{LABEL}.role')
        in {'kernel', 'installer', 'downloader'}
    ]


def stop_project(project):
    for container in owned_containers(project, 'kernel'):
        container.remove(force=True)


def run(role, project, command, options):
    mounts = options['mounts']
    environment = options['environment']
    network = options.get('network', 'none')
    notebook = options.get('notebook', '')
    budget = options.get(
        'budget', 'STUDIO_KERNEL' if role == 'kernel' else 'STUDIO_INSTALL'
    )
    return client().containers.run(
        options.get('image')
        or os.environ.get('STUDIO_KERNEL_IMAGE', 'empiricml-studio-python-kernel'),
        command=command,
        detach=True,
        user='1000:1000',
        read_only=True,
        network_mode=network,
        cap_drop=['ALL'],
        security_opt=['no-new-privileges'],
        mem_limit=os.environ.get(f'{budget}_MEMORY', '1g'),
        memswap_limit=os.environ.get(f'{budget}_MEMORY', '1g'),
        nano_cpus=int(
            float(os.environ.get(f'{budget}_CPUS', options.get('default_cpus', '0.5')))
            * 1_000_000_000
        ),
        pids_limit=128,
        mounts=mounts,
        environment=environment,
        tmpfs={
            '/tmp': 'rw,nosuid,nodev,size=128m,mode=1777',
            '/work': 'rw,nosuid,nodev,size=268435456,uid=1000,gid=1000',
        },
        working_dir='/work',
        labels={
            LABEL: instance(),
            f'{LABEL}.project': project,
            f'{LABEL}.role': role,
            f'{LABEL}.notebook': notebook or '',
            f'{LABEL}.kernel': options.get('kernel', ''),
        },
        log_config=docker.types.LogConfig(
            type='json-file', config={'max-size': '1m', 'max-file': '1'}
        ),
    )


def writable_directory(path):
    Path(path).mkdir(parents=True, exist_ok=True)
    os.chown(path, 1000, 1000)
