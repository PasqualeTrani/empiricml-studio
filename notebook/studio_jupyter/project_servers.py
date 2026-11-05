"""Own the lifecycle of one native Notebook server per project."""

import asyncio
import os
import secrets
import socket
import subprocess
import sys
from pathlib import Path

from studio.db import session
from studio.records import records
from tornado.httpclient import AsyncHTTPClient, HTTPRequest
from tornado.web import HTTPError

SERVERS = {}
SERVER_LOCKS = {}


async def project_server(project, origin):
    lock = SERVER_LOCKS.setdefault(project, asyncio.Lock())
    async with lock:
        return await start_project_server(project, origin)


async def start_project_server(project, origin):
    if project in SERVERS and SERVERS[project]['process'].poll() is None:
        return SERVERS[project]
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
    token = secrets.token_urlsafe(32)
    runtime = Path('/runtime') / project
    runtime.mkdir(parents=True, exist_ok=True)
    env = {
        **os.environ,
        'STUDIO_PROJECT_ID': project,
        'STUDIO_JUPYTER_PORT': str(port),
        'STUDIO_JUPYTER_TOKEN': token,
        'STUDIO_PARENT_ORIGIN': origin,
        'JUPYTER_RUNTIME_DIR': str(runtime),
        'JUPYTER_CONFIG_DIR': str(runtime / 'config'),
    }
    log = open(runtime / 'server.log', 'ab')
    process = subprocess.Popen(
        [
            sys.executable,
            '-m',
            'notebook',
            '--config=/opt/studio/studio_jupyter/server_config.py',
        ],
        env=env,
        stdout=log,
        stderr=log,
    )
    log.close()
    server = {'port': port, 'token': token, 'process': process}
    SERVERS[project] = server
    for _ in range(150):
        if process.poll() is not None:
            raise HTTPError(
                503, 'Jupyter failed to start; inspect the project server log'
            )
        try:
            await AsyncHTTPClient().fetch(
                HTTPRequest(
                    f'http://127.0.0.1:{port}/p/{project}/api',
                    headers={'Authorization': f'token {token}'},
                )
            )
            return server
        except Exception:
            await asyncio.sleep(0.2)
    raise HTTPError(503, 'Jupyter startup timed out')


def cleanup_servers():
    with session() as db:
        projects = {record.id for record in records(db, 'project')}
    for project, server in list(SERVERS.items()):
        if project not in projects:
            server['process'].terminate()
            del SERVERS[project]
            SERVER_LOCKS.pop(project, None)
