"""Generate editable Python and explicit associations from authoring settings."""

from studio.datascripts.storage import DEFAULT_CODE
from studio.etl_schemas import FileExtract
from studio.project_datasets import validate_source
from studio.project_files import file_format, snapshot


def generate(db, project_id, body):
    mode = body.get('mode', 'connection')
    source = body.get('source', body)
    if mode == 'code':
        return {'code': DEFAULT_CODE, 'connections': {}, 'files': {}}
    if mode == 'file':
        files = {'source': source.get('fileId')}
        file = snapshot(db, project_id, files)['source']
        options = {key: value for key, value in source.items() if key != 'fileId'}
        if {'path', 'format'} & options.keys():
            raise ValueError('Project file paths and formats cannot be overridden')
        contract = FileExtract(
            path=file['id'], format=file_format(file['name']), **options
        )
        options = contract.model_dump(exclude={'path', 'format'})
        arguments = ', '.join(f'{key}={value!r}' for key, value in options.items())
        helper = 'read_project_file'
        call = f"{helper}('source', {arguments})"
        connections = {}
    elif mode == 'connection':
        connector = validate_source(db, project_id, source)
        params = {key: value for key, value in source.items() if key != 'connectorId'}
        if connector.data['kind'] == 's3':
            path = params.pop('path')
            arguments = ', '.join(f'{key}={value!r}' for key, value in params.items())
            helper = 'read_file'
            call = f"{helper}('source', {path!r}, {arguments})"
        else:
            helper = 'read_sql'
            call = f"{helper}('source', {params['query']!r})"
        connections = {'source': connector.id}
        files = {}
    else:
        raise ValueError('Unknown Datascript mode')
    return {
        'code': f'from studio_datascript import {helper}\n\n\ndef main():\n    return {call}\n',
        'connections': connections,
        'files': files,
    }
