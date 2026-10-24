"""Allowlisted connection settings shared by the API and visual forms."""

CATALOG = {
    'local': ('File locali', [], []),
    'sql': ('SQL generico', ['dialect'], ['uri']),
    'postgresql': ('PostgreSQL', [], ['uri']),
    'mysql': ('MySQL', [], ['uri']),
    'sqlserver': ('SQL Server', [], ['uri']),
    'sqlite': ('SQLite', ['path'], []),
    'oracle': ('Oracle', [], ['uri']),
    'redshift': ('Redshift', [], ['uri']),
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
        ['accessKeyId', 'secretAccessKey', 'sessionToken'],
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
    if set(body.configuration) - set(fields) or set(secrets) - set(secret_fields):
        raise ValueError('Unknown connector configuration field')
    if (
        body.kind == 'sql'
        and body.configuration.get('dialect') not in {'postgres', 'mysql', 'tsql', 'oracle'}
    ):
        raise ValueError('Select a supported SQL dialect')
