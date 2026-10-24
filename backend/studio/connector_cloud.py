"""Official cloud database clients with explicit ownership of connection resources."""

import json
import os
from contextlib import closing

import polars as pl


def read_bigquery(config, secrets, query):
    from google.cloud import bigquery
    from google.oauth2 import service_account

    credentials = service_account.Credentials.from_service_account_info(
        json.loads(secrets['serviceAccount'])
    )
    with closing(
        bigquery.Client(
            project=config['project'],
            credentials=credentials,
            location=config.get('location'),
        )
    ) as client:
        job = client.query(query, timeout=external_timeout())
        try:
            return pl.from_arrow(job.result(timeout=external_timeout()).to_arrow())
        finally:
            if not job.done():
                job.cancel()


def read_snowflake(config, secrets, query):
    import snowflake.connector
    from cryptography.hazmat.primitives import serialization

    options = {
        **config,
        'login_timeout': external_timeout(),
        'network_timeout': external_timeout(),
    }
    if secrets.get('privateKey'):
        key = serialization.load_pem_private_key(
            secrets['privateKey'].encode(), password=None
        )
        options['private_key'] = key.private_bytes(
            serialization.Encoding.DER,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    else:
        options['password'] = secrets['password']
    with closing(snowflake.connector.connect(**options)) as connection:
        with closing(connection.cursor()) as cursor:
            cursor.execute(query, timeout=external_timeout())
            table = cursor.fetch_arrow_all()
            if table is None:
                return pl.DataFrame(
                    schema={column[0]: pl.Null for column in cursor.description}
                )
            return pl.from_arrow(table)


def read_databricks(config, secrets, query):
    from databricks import sql

    with sql.connect(
        server_hostname=config['hostname'],
        http_path=config['httpPath'],
        access_token=secrets['token'],
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute(query)
            return pl.from_arrow(cursor.fetchall_arrow())


def external_timeout():
    return int(os.environ.get('ETL_EXTERNAL_TIMEOUT_SECONDS', '60'))


def read_cloud_sql(kind, config, secrets, query):
    readers = {
        'bigquery': read_bigquery,
        'snowflake': read_snowflake,
        'databricks': read_databricks,
    }
    return readers[kind](config, secrets, query)
