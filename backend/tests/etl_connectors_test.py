"""Trust boundaries and resource ownership independent of live cloud credentials."""

from io import BytesIO
from unittest.mock import MagicMock
from zipfile import ZipFile

import polars as pl
import pytest
from studio.connector_secrets import encrypt
from studio.connector_sql import validate_query
from studio.connectors import LocalConnector, S3Connector, SqlConnector
from studio.etl_schemas import FileExtract, SqlExtract
from studio.source_directories import source_root


@pytest.mark.parametrize(
    'query',
    [
        'DELETE FROM data',
        'SELECT 1; SELECT 2',
        'WITH removed AS (DELETE FROM data RETURNING *) SELECT * FROM removed',
        'SELECT * INTO copy FROM data',
        'SELECT * FROM data FOR UPDATE',
        "SELECT pg_read_file('/etc/passwd')",
    ],
)
def test_write_and_multistatement_queries_rejected(query):
    with pytest.raises(ValueError):
        validate_query(query, 'postgresql', {})


@pytest.mark.parametrize(
    ('kind', 'query'),
    [
        ('postgresql', 'WITH x AS (SELECT 1 AS a) SELECT * FROM x'),
        ('sqlserver', 'SELECT TOP 10 * FROM [data]'),
        ('oracle', 'SELECT 1 FROM DUAL'),
        ('mysql', 'SELECT `value` FROM `data`'),
        ('bigquery', 'SELECT * FROM `project.dataset.table`'),
    ],
)
def test_dialect_read_queries(kind, query):
    assert validate_query(query, kind, {}) == query


def test_local_source_rejects_traversal_and_symlink(tmp_path):
    outside = tmp_path / 'outside.csv'
    outside.write_text('x\n1\n')
    root = source_root() / 'confined'
    root.mkdir(parents=True, exist_ok=True)
    link = root / 'linked.csv'
    link.unlink(missing_ok=True)
    link.symlink_to(outside)
    adapter = LocalConnector(
        {'projectId': 'confined', 'configuration': {'directory': 'confined'}}
    )
    for path in ['../../outside.csv', str(outside), 'linked.csv']:
        with pytest.raises(ValueError):
            adapter.load_data(FileExtract(path=path, format='csv'))


def test_real_excel_source():
    root = source_root() / 'excel'
    root.mkdir(parents=True, exist_ok=True)
    path = root / 'book.xlsx'
    # Minimal Office Open XML workbook exercises the actual fastexcel reader.
    files = {
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>value</t></is></c></row><row r="2"><c r="A2"><v>42</v></c></row></sheetData></worksheet>',
    }
    buffer = BytesIO()
    with ZipFile(buffer, 'w') as archive:
        for name, contents in files.items():
            archive.writestr(name, contents)
    path.write_bytes(buffer.getvalue())
    frame = (
        LocalConnector({'projectId': 'excel', 'configuration': {'directory': 'excel'}})
        .load_data(FileExtract(path='book.xlsx', format='excel'))
        .collect()
    )
    assert frame['value'][0] == 42


def test_s3_prefix_credentials_and_lazy_scan(monkeypatch):
    scan = MagicMock(return_value=pl.DataFrame({'x': [1]}).lazy())
    monkeypatch.setattr(pl, 'scan_parquet', scan)
    adapter = S3Connector(
        {
            'configuration': {
                'bucket': 'bucket',
                'prefix': 'allowed',
                'region': 'eu-west-1',
            },
            'encryptedSecrets': encrypt(
                {'accessKeyId': 'key', 'secretAccessKey': 'secret'}
            ),
        }
    )
    assert (
        adapter.load_data(FileExtract(path='data.parquet', format='parquet'))
        .collect()
        .height
        == 1
    )
    assert scan.call_args.args[0] == 's3://bucket/allowed/data.parquet'
    assert scan.call_args.kwargs['storage_options']['aws_secret_access_key'] == 'secret'
    for path in ['../escape', '/escape', 's3://other/key']:
        with pytest.raises(ValueError):
            adapter.location(path)


def test_redshift_uses_cursor_protocol(monkeypatch):
    read = MagicMock(return_value=pl.DataFrame({'x': [1]}))
    monkeypatch.setattr(pl, 'read_database_uri', read)
    adapter = SqlConnector(
        {
            'kind': 'redshift',
            'configuration': {
                'host': 'host',
                'port': '5439',
                'user': 'user',
                'database': 'db',
            },
            'encryptedSecrets': encrypt({'password': 'password'}),
        }
    )
    adapter.load_data(SqlExtract(query='SELECT 1')).collect()
    assert read.call_args.kwargs['protocol'] == 'cursor'
    assert read.call_args.args[1].startswith('postgresql://')


def test_cloud_clients_close_resources(monkeypatch):
    import databricks.sql
    import snowflake.connector
    from studio.connector_cloud import read_databricks, read_snowflake

    connection = MagicMock()
    cursor = connection.cursor.return_value
    cursor.fetch_arrow_all.return_value = pl.DataFrame({'x': [1]}).to_arrow()
    monkeypatch.setattr(snowflake.connector, 'connect', lambda **_: connection)
    assert (
        read_snowflake(
            {'account': 'example'}, {'password': 'secret'}, 'SELECT 1'
        ).height
        == 1
    )
    cursor.close.assert_called_once()
    connection.close.assert_called_once()
    cursor.execute.side_effect = RuntimeError('driver failure')
    with pytest.raises(RuntimeError):
        read_snowflake({'account': 'example'}, {'password': 'secret'}, 'SELECT 1')
    assert connection.close.call_count == 2
    connection = MagicMock()
    cursor = (
        connection.__enter__.return_value.cursor.return_value.__enter__.return_value
    )
    cursor.fetchall_arrow.return_value = pl.DataFrame({'x': [1]}).to_arrow()
    monkeypatch.setattr(databricks.sql, 'connect', lambda **_: connection)
    assert (
        read_databricks(
            {'hostname': 'host', 'httpPath': 'sql/path'},
            {'token': 'secret'},
            'SELECT 1',
        ).height
        == 1
    )
    connection.__exit__.assert_called_once()


def test_bigquery_client_closes_and_cancels_on_failure(monkeypatch):
    from google.cloud import bigquery
    from google.oauth2 import service_account
    from studio.connector_cloud import read_bigquery

    client = MagicMock()
    job = client.query.return_value
    job.result.return_value.to_arrow.return_value = pl.DataFrame({'x': [1]}).to_arrow()
    monkeypatch.setattr(
        service_account.Credentials, 'from_service_account_info', lambda _: None
    )
    monkeypatch.setattr(bigquery, 'Client', lambda **_: client)
    assert (
        read_bigquery(
            {'project': 'project'}, {'serviceAccount': '{}'}, 'SELECT 1'
        ).height
        == 1
    )
    client.close.assert_called_once()
    job.result.side_effect = TimeoutError('timeout')
    job.done.return_value = False
    with pytest.raises(TimeoutError):
        read_bigquery({'project': 'project'}, {'serviceAccount': '{}'}, 'SELECT 1')
    job.cancel.assert_called_once()
    assert client.close.call_count == 2


def test_driver_errors_redact_password_and_service_account():
    from studio.connector_secrets import safe_error

    record = {
        'encryptedSecrets': encrypt(
            {'uri': 'postgresql://user:p%40ss@host/db', 'token': 'secret-token'}
        )
    }
    assert (
        safe_error(
            ValueError('connection user p@ss secret-token failed'), {'c': record}
        )
        == 'connection [redacted] [redacted] [redacted] failed'
    )


def test_malformed_sql_is_a_validation_error():
    with pytest.raises(ValueError, match='query'):
        validate_query('SELECT * FROM', 'postgresql', {})


def test_encoded_password_is_redacted_without_a_stored_uri():
    from studio.connector_secrets import safe_error

    record = {'encryptedSecrets': encrypt({'password': 'p@ss:/?'})}
    assert (
        safe_error(ValueError('failed p%40ss%3A%2F%3F p@ss:/?'), {'c': record})
        == 'failed [redacted] [redacted]'
    )


def test_generic_oracle_connection_test_uses_dual(monkeypatch):
    read = MagicMock(return_value=pl.DataFrame({'x': [1]}))
    monkeypatch.setattr(pl, 'read_database_uri', read)
    adapter = SqlConnector(
        {
            'kind': 'sql',
            'configuration': {
                'dialect': 'oracle',
                'host': 'host',
                'port': '1521',
                'user': 'user',
                'service': 'service',
            },
            'encryptedSecrets': encrypt({'password': 'password'}),
        }
    )
    adapter.test()
    assert read.call_args.args[0] == 'SELECT 1 FROM DUAL'
    assert read.call_args.args[1].endswith('/service')
