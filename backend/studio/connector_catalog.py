"""Allowlisted connection settings shared by the API and visual forms."""

CATALOG = {
    'local': ('File locali', ['directory'], []),
    'sql': (
        'SQL generico',
        ['dialect', 'host', 'port', 'user', 'database', 'service'],
        ['password'],
    ),
    'postgresql': ('PostgreSQL', ['host', 'port', 'user', 'database'], ['password']),
    'mysql': ('MySQL', ['host', 'port', 'user', 'database'], ['password']),
    'sqlserver': ('SQL Server', ['host', 'port', 'user', 'database'], ['password']),
    'sqlite': ('SQLite', ['path'], []),
    'oracle': ('Oracle', ['host', 'port', 'user', 'service'], ['password']),
    'redshift': ('Redshift', ['host', 'port', 'user', 'database'], ['password']),
    'bigquery': ('BigQuery', ['project', 'location'], ['serviceAccount']),
    'snowflake': (
        'Snowflake',
        ['account', 'user', 'warehouse', 'database', 'schema', 'role'],
        ['password', 'privateKey'],
    ),
    'databricks': ('Databricks', ['hostname', 'httpPath'], ['token']),
    's3': (
        'Amazon S3',
        ['region', 'bucket', 'prefix'],
        ['accessKeyId', 'secretAccessKey'],
    ),
}
DIALECTS = {
    'postgresql': 'postgres',
    'sqlserver': 'tsql',
    'sqlite': 'sqlite',
    'mysql': 'mysql',
    'oracle': 'oracle',
    'redshift': 'redshift',
    'bigquery': 'bigquery',
    'snowflake': 'snowflake',
    'databricks': 'databricks',
}


def connector_catalog():
    return [
        {
            'kind': kind,
            'label': label,
            'fields': fields,
            'secrets': secrets,
            'family': 'file' if kind in {'local', 's3'} else 'sql',
        }
        for kind, (label, fields, secrets) in CATALOG.items()
    ]


def validate_configuration(body, secrets):
    _, fields, secret_fields = CATALOG[body.kind]
    if body.kind == 'local':
        fields = [*fields, 'location', 'directoryId']
    if set(body.configuration) - set(fields) or set(secrets) - set(secret_fields):
        raise ValueError('Unknown connector configuration field')
    if body.kind == 'sql' and body.configuration.get('dialect') not in {
        'postgres',
        'mysql',
        'tsql',
        'oracle',
    }:
        raise ValueError('Select a supported SQL dialect')

    if body.kind in {'sql', 'postgresql', 'mysql', 'sqlserver', 'oracle', 'redshift'}:
        validate_database(body, secrets)
    if body.kind == 's3' and (
        not body.configuration.get('bucket')
        or not all(secrets.get(k) for k in ['accessKeyId', 'secretAccessKey'])
    ):
        raise ValueError('S3 bucket, access key ID and secret access key are required')
    validate_local_source(body)


def validate_local_source(body):
    if body.kind == 'local' and body.configuration.get('location') == 'browser':
        from studio.browser_inputs import validate_directory

        validate_directory(body.configuration)
        return
    if body.kind == 'local' and (
        'location' in body.configuration or 'directoryId' in body.configuration
    ):
        raise ValueError('Invalid local folder configuration')
    if body.kind in {'local', 'sqlite'}:
        from studio.source_directories import confined_path

        field = 'directory' if body.kind == 'local' else 'path'
        if not body.configuration.get(field):
            raise ValueError('Select a local source path')
        path = confined_path(body.configuration[field])
        if body.kind == 'local' and not path.is_dir():
            raise ValueError('Select a source directory')
        if body.kind == 'sqlite' and not path.is_file():
            raise ValueError('Select a SQLite file')


def validate_database(body, secrets):
    required = [
        'host',
        'port',
        'user',
        'service'
        if body.kind == 'oracle' or body.configuration.get('dialect') == 'oracle'
        else 'database',
    ]
    if any(
        not body.configuration.get(key, '').strip() for key in required
    ) or not secrets.get('password'):
        raise ValueError('Host, port, user, password and database/service are required')
    port = body.configuration['port']
    if not port.isdecimal() or not 1 <= int(port) <= 65535:
        raise ValueError('Port must be between 1 and 65535')
    if any(char in body.configuration['host'] for char in '/@?#'):
        raise ValueError('Invalid database host')
