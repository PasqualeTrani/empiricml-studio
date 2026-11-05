"""Read and publish bounded JSON across the untrusted kernel filesystem boundary."""

import json
import os
import tempfile
from pathlib import Path

MAX_STATE_BYTES = 1024 * 1024


def read_json(path, default):
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return default
    with os.fdopen(descriptor, 'rb') as stream:
        raw = stream.read(MAX_STATE_BYTES + 1)
    if len(raw) > MAX_STATE_BYTES:
        raise ValueError('Execution metadata exceeds its budget')
    return json.loads(raw)


def write_json(path, data):
    descriptor, temporary = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(descriptor, 'w') as stream:
            json.dump(data, stream)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)
