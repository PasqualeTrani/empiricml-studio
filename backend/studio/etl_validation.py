"""Validate node parameters without contacting external sources during submission."""

from studio.connector_sql import validate_query
from studio.etl_catalog import parameters
from studio.etl_expressions import expression
from studio.etl_schemas import FileExtract, SqlExtract


def validate_node(node, connector=None):
    try:
        operation = node['operation']
        values = parameters(operation, node['parameters'])
        if operation == 'extract':
            validate_extract(connector, values)
        else:
            validate_transform(operation, values)
    except (ValueError, KeyError, TypeError) as error:
        raise ValueError(f'Node {node["id"]}: {error}') from None


def validate_extract(connector, values):
    params = {key: value for key, value in values.items() if key != 'connectorId'}
    if connector['kind'] in {'local', 's3'}:
        FileExtract(**params)
    else:
        request = SqlExtract(**params)
        validate_query(request.query, connector['kind'], connector['configuration'])


def require_fields(values, fields):
    for field in fields:
        if not values.get(field):
            raise ValueError(f'{field}: provide a value')


def validate_transform(operation, values):
    if operation in {'calculate', 'text', 'date', 'window'}:
        require_fields(values, ['alias'])
    if (
        operation in {'date', 'window'}
        or operation == 'text'
        and values['action'] != 'concat'
    ):
        require_fields(values, ['column'])
    if operation == 'text' and values['action'] == 'concat':
        require_fields(values, ['columns'])
    if operation == 'date' and values['action'] == 'difference':
        require_fields(values, ['other'])
    if (
        operation in {'slice', 'unique', 'window'}
        or operation == 'fill'
        and values['strategy'] != 'value'
    ):
        require_fields(values, ['orderBy'])
    if operation == 'rename':
        require_fields(values, ['mapping'])
        for item in values['mapping']:
            require_fields(item, ['from', 'to'])
    if operation in {'filter', 'calculate'}:
        expression(values['predicate' if operation == 'filter' else 'expression'])
    if operation == 'aggregate':
        require_fields(values, ['aggregations'])
        for item in values['aggregations']:
            require_fields(item, ['column', 'function', 'alias'])
            if item['function'] in {'first', 'last'}:
                require_fields(values, ['orderBy'])
    if operation == 'pivot':
        require_fields(values, ['on', 'values', 'index', 'onValues'])
    if operation == 'join' and values['how'] != 'cross':
        require_fields(values, ['leftOn', 'rightOn'])
        if len(values['leftOn']) != len(values['rightOn']):
            raise ValueError('leftOn/rightOn: provide matching join keys')
        if values['how'] == 'asof' and len(values['leftOn']) != 1:
            raise ValueError('leftOn/rightOn: as-of requires one key on each side')
