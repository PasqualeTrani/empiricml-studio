"""Queue records survive browser reconnects; execution times come from the kernel."""

import json
import time
from pathlib import Path

from jupyter_server.services.kernels.connection.channels import (
    deserialize_msg_from_ws_v1,
)

from studio_jupyter import containers
from studio_jupyter.runtime_files import read_json, write_json


def message_parts(message, protocol):
    if protocol == 'v1.kernel.websocket.jupyter.org':
        _, frames = deserialize_msg_from_ws_v1(message)
        return [json.loads(frame) for frame in frames[:4]]
    if not isinstance(message, str):
        return [{}, {}, {}, {}]
    payload = json.loads(message)
    return [
        payload.get(key, {})
        for key in ('header', 'parent_header', 'metadata', 'content')
    ]


def record_reply(project, kernel, message, protocol):
    header, parent, _, content = message_parts(message, protocol)
    if header.get('msg_type') != 'execute_reply' or content.get('status') not in {
        'abort',
        'aborted',
    }:
        return
    path = Path('/runtime') / project / kernel / 'queued.json'
    queued = read_json(path, {})
    identifier = parent.get('msg_id')
    if identifier in queued:
        queued[identifier]['status'] = 'abort'
        write_json(path, queued)


def record_request(project, kernel, message, protocol):
    header, _, metadata, _ = message_parts(message, protocol)
    if header.get('msg_type') != 'execute_request' or not isinstance(
        metadata.get('cellId'), str
    ):
        return
    directory = Path('/runtime') / project / kernel
    if not directory.is_dir():
        return
    path = directory / 'queued.json'
    queued = read_json(path, {})
    if len(queued) >= 2000:
        queued.pop(next(iter(queued)))
    queued[header['msg_id']] = {
        'request': header['msg_id'],
        'cell': metadata['cellId'],
        'status': 'queued',
        'queued': time.time(),
    }
    write_json(path, queued)


def snapshot(project, kernel):
    directory = Path('/runtime') / project / kernel
    result = {}
    for filename in ('queued.json', 'timings.json'):
        path = directory / filename
        result.update(read_json(path, {}))
    active = [
        item for item in result.values() if item.get('status') in {'queued', 'running'}
    ]
    if active:
        running = any(
            item.labels.get(f'{containers.LABEL}.kernel') == kernel
            and item.status == 'running'
            for item in containers.owned_containers(project, 'kernel')
        )
        if not running:
            for item in active:
                item['status'] = 'interrupted'
                item.pop('duration', None)
    # Keep the most recent request per cell, ordered by actual server submission.
    latest = {}
    for timing in result.values():
        cell = timing.get('cell')
        if cell:
            latest[cell] = timing
    return {
        'timings': {item['request']: item for item in latest.values()},
        'now': time.time(),
    }
