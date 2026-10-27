"""Dialect-aware single-query validation before database access."""

import sqlglot
from sqlglot import exp
from studio.connector_catalog import DIALECTS

FORBIDDEN = (
    exp.DDL,
    exp.DML,
    exp.Command,
    exp.Into,
    exp.Lock,
    exp.Transaction,
)
UNSAFE_FUNCTIONS = {
    'pg_read_file',
    'pg_read_binary_file',
    'pg_ls_dir',
    'pg_sleep',
    'dblink',
    'dblink_exec',
    'load_file',
    'sleep',
    'benchmark',
    'read_csv',
    'read_parquet',
    'load_extension',
    'writefile',
    'readfile',
    'nextval',
    'setval',
    'set_config',
    'sys_exec',
    'sys_eval',
}


def validate_query(query, kind, configuration):
    dialect = configuration.get('dialect') if kind == 'sql' else DIALECTS[kind]
    try:
        statements = sqlglot.parse(query, read=dialect)
    except sqlglot.errors.ParseError:
        raise ValueError('query: invalid SQL for the selected dialect') from None
    if len(statements) != 1 or not isinstance(statements[0], exp.Query):
        raise ValueError('Extract requires one read-only SELECT query')
    for node in statements[0].walk():
        if isinstance(node, FORBIDDEN):
            raise ValueError(
                'Extract query cannot modify data, lock rows or write files'
            )
        validate_function(node)
    return query


def validate_function(node):
    if isinstance(node, exp.Func):
        name = node.name if isinstance(node, exp.Anonymous) else node.sql_name()
        if name.lower() in UNSAFE_FUNCTIONS:
            raise ValueError('Extract query contains a prohibited function')
