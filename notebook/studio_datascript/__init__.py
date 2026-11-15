"""Connection helpers for the isolated Datascript runtime."""

import io
import json
import socket
import struct

MAX_RESPONSE = 256 * 1024 * 1024


def receive(stream, size):
    chunks = bytearray()
    while len(chunks) < size:
        chunk = stream.recv(min(size - len(chunks), 1024 * 1024))
        if not chunk:
            raise RuntimeError('Connection service closed the response')
        chunks.extend(chunk)
    return bytes(chunks)


def request(connection, method, parameters):
    import polars as pl

    payload = json.dumps(
        {'connection': connection, 'method': method, 'parameters': parameters}
    ).encode()
    if len(payload) > 65536:
        raise ValueError('Connection request exceeds 64 KiB')
    with socket.socket(socket.AF_UNIX) as stream:
        stream.settimeout(300)
        stream.connect('/channel/broker.sock')
        stream.sendall(struct.pack('!I', len(payload)) + payload)
        size = struct.unpack('!I', receive(stream, 4))[0]
        if size > 65536:
            raise ValueError('Invalid connection response header')
        header = json.loads(receive(stream, size))
        if 'error' in header:
            raise ValueError(header['error'])
        size = header['size']
        if not 0 <= size <= MAX_RESPONSE:
            raise ValueError('Connection result exceeds 256 MiB')
        return pl.read_parquet(io.BytesIO(receive(stream, size)))


def read_sql(connection, query):
    """Read a validated, read-only query through an explicitly associated alias."""
    return request(connection, 'sql', {'query': query})


def read_file(connection, path, **options):
    """Read an S3 file through an explicitly associated connection."""
    return request(connection, 'file', {'path': path, **options})


def read_project_file(alias, **options):
    """Read an immutable file explicitly associated with this Datascript."""
    return request(alias, 'project_file', options)
