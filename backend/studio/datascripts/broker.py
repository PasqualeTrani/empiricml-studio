"""Trusted connection service. Credentials never cross the private job socket."""

import io
import json
import socket
import struct

from studio.connector_secrets import safe_error
from studio.connectors import extract, scan_file
from studio.etl_schemas import FileExtract
from studio.project_files import file_format, file_path

MAX_RESULT = 256 * 1024 * 1024


def receive(stream, size):
    result = bytearray()
    while len(result) < size:
        chunk = stream.recv(size - len(result))
        if not chunk:
            raise ValueError('Incomplete connection request')
        result.extend(chunk)
    return result


def read(job, request):
    alias = request['connection']
    if request['method'] == 'project_file':
        file = job['projectFiles'].get(alias)
        if not file or file['projectId'] != job['projectId']:
            raise ValueError('File alias is not associated with this Datascript')
        params = request['parameters']
        if {'path', 'format'} & params.keys():
            raise ValueError('Project file paths and formats cannot be overridden')
        contract = FileExtract(
            path=file['id'], format=file_format(file['name']), **params
        )
        return scan_file(file_path(file['id']), contract)
    connection = job['connectors'].get(alias)
    if not connection:
        raise ValueError('Connection alias is not associated with this Datascript')
    method = 'file' if connection['kind'] == 's3' else 'sql'
    if request['method'] != method:
        raise ValueError('Helper does not match the connection family')
    params = request['parameters']
    return extract(connection, params)


def respond(stream, job):
    stream.settimeout(10)
    data = b''
    try:
        size = struct.unpack('!I', receive(stream, 4))[0]
        if not 0 < size <= 65536:
            raise ValueError('Connection request exceeds 64 KiB')
        request = json.loads(receive(stream, size))
        output = io.BytesIO()
        read(job, request).collect().write_parquet(output)
        data = output.getvalue()
        if len(data) > MAX_RESULT:
            raise ValueError('Connection result exceeds 256 MiB')
        header = {'size': len(data)}
    except Exception as error:
        header = {'error': safe_error(error, job['connectors'])[:16000]}
        data = b''
    payload = json.dumps(header).encode()
    stream.sendall(struct.pack('!I', len(payload)) + payload + data)


def serve(path, job):
    with socket.socket(socket.AF_UNIX) as server:
        server.bind(str(path))
        path.chmod(0o666)
        server.listen(4)
        while True:
            stream, _ = server.accept()
            with stream:
                try:
                    respond(stream, job)
                except (OSError, ValueError):
                    continue
