"""Typed source adapters. Database and Excel reads materialize before becoming lazy."""

import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote

import polars as pl
from studio.connector_secrets import decrypt
from studio.connector_sql import validate_query
from studio.etl_schemas import FileExtract, SqlExtract
from studio.source_directories import confined_path


def scan_file(path, params, storage_options=None):
    if params.format == 'parquet':
        return pl.scan_parquet(path, storage_options=storage_options)
    if params.format == 'csv':
        return pl.scan_csv(
            path,
            separator=params.separator,
            has_header=params.header,
            skip_rows=params.skipRows,
            storage_options=storage_options,
        )
    return pl.read_excel(
        path,
        sheet_name=params.sheet,
        has_header=params.header,
        read_options={'header_row': params.skipRows}
        if params.header
        else {'skip_rows': params.skipRows},
    ).lazy()


@dataclass
class LocalConnector:
    record: dict

    def load_data(self, params: FileExtract) -> pl.LazyFrame:
        return scan_file(
            confined_path(
                params.path, confined_path(self.record['configuration']['directory'])
            ),
            params,
        )

    def test(self):
        if not confined_path(self.record['configuration']['directory']).is_dir():
            raise ValueError('Source directory is unavailable')
        return {'message': 'Source directory available'}


@dataclass
class SqlConnector:
    record: dict

    def load_data(self, params: SqlExtract) -> pl.LazyFrame:
        kind, config = self.record['kind'], self.record['configuration']
        query = validate_query(params.query, kind, config)
        secrets = decrypt(self.record)
        if kind == 'sqlite':
            path = confined_path(config['path'])
            with closing(sqlite3.connect(f'{path.as_uri()}?mode=ro', uri=True)) as conn:
                conn.execute('PRAGMA query_only=ON')
                return pl.read_database(query, conn).lazy()
        from studio.connector_cloud import read_cloud_sql

        if kind in {'bigquery', 'snowflake', 'databricks'}:
            return read_cloud_sql(kind, config, secrets, query).lazy()
        dialect = config.get('dialect') if kind == 'sql' else kind
        scheme = {
            'postgres': 'postgresql',
            'sqlserver': 'mssql',
            'tsql': 'mssql',
            'redshift': 'postgresql',
        }.get(dialect, dialect)
        database = config['service' if dialect == 'oracle' else 'database']
        uri = f'{scheme}://{quote(config["user"], safe="")}:{quote(secrets["password"], safe="")}@{config["host"]}:{config["port"]}/{quote(database, safe="")}'
        return pl.read_database_uri(
            query,
            uri,
            engine='connectorx',
            protocol='cursor' if kind == 'redshift' else 'binary',
        ).lazy()

    def test(self):
        dialect = self.record['configuration'].get('dialect', self.record['kind'])
        query = 'SELECT 1 FROM DUAL' if dialect == 'oracle' else 'SELECT 1'
        self.load_data(SqlExtract(query=query)).collect()
        return {'message': 'Connection verified'}


@dataclass
class S3Connector:
    record: dict

    def location(self, relative):
        config = self.record['configuration']
        prefix = config.get('prefix', '').strip('/')
        if (
            not relative
            or relative.startswith('/')
            or '..' in relative.split('/')
            or '://' in relative
        ):
            raise ValueError('Path must be relative to the allowed S3 prefix')
        return '/'.join(filter(None, [prefix, relative]))

    def client(self):
        import boto3
        from botocore.config import Config
        from studio.connector_cloud import external_timeout

        secrets = decrypt(self.record)
        return boto3.client(
            's3',
            config=Config(
                connect_timeout=external_timeout(), read_timeout=external_timeout()
            ),
            region_name=self.record['configuration'].get('region'),
            aws_access_key_id=secrets.get('accessKeyId'),
            aws_secret_access_key=secrets.get('secretAccessKey'),
        )

    def load_data(self, params: FileExtract) -> pl.LazyFrame:
        config, secrets = self.record['configuration'], decrypt(self.record)
        key = self.location(params.path)
        if params.format == 'excel':
            with TemporaryDirectory() as directory, closing(self.client()) as client:
                path = Path(directory) / 'source.xlsx'
                client.download_file(config['bucket'], key, str(path))
                return scan_file(path, params)
        options = {
            'aws_region': config.get('region'),
            'aws_access_key_id': secrets.get('accessKeyId'),
            'aws_secret_access_key': secrets.get('secretAccessKey'),
        }
        return scan_file(
            f's3://{config["bucket"]}/{key}',
            params,
            {key: value for key, value in options.items() if value},
        )

    def test(self):
        config = self.record['configuration']
        with closing(self.client()) as client:
            client.list_objects_v2(
                Bucket=config['bucket'],
                Prefix=(config.get('prefix', '').strip('/') + '/')
                if config.get('prefix')
                else '',
                MaxKeys=1,
            )
        return {'message': 'S3 access verified'}


def connector(record):
    adapter = {'local': LocalConnector, 's3': S3Connector}.get(
        record['kind'], SqlConnector
    )
    return adapter(record)


def extract(record, parameters):
    params = {key: value for key, value in parameters.items() if key != 'connectorId'}
    contract = FileExtract if record['kind'] in {'local', 's3'} else SqlExtract
    request = contract(**params)
    if isinstance(request, SqlExtract):
        validate_query(request.query, record['kind'], record['configuration'])
    try:
        return connector(record).load_data(request)
    except Exception as error:
        # Drivers can include complete credential-bearing URIs in their exceptions.
        raise ValueError(
            f'Extract source: {type(error).__name__}; verify access and extraction parameters'
        ) from None
