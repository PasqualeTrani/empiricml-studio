"""Create real project datasets through the connector/materialization contract."""

from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from studio.db import Record, session
from studio.etl_execution import execute, process_etl
from studio.source_directories import source_root


def materialize(client, project, name, content, separator=','):
    root = source_root()
    root.mkdir(parents=True, exist_ok=True)
    filename = uuid4().hex + Path(name).suffix
    (root / filename).write_bytes(
        content.encode() if isinstance(content, str) else content
    )
    connector = client.post(
        f'/api/v1/projects/{project["id"]}/connectors',
        json={
            'name': 'Fixture source',
            'kind': 'local',
            'configuration': {'directory': '.'},
        },
    )
    assert connector.status_code == 201, connector.text
    dataset = client.post(
        f'/api/v1/projects/{project["id"]}/datasets',
        json={
            'name': Path(name).name,
            'source': {
                'connectorId': connector.json()['id'],
                'path': filename,
                'format': 'parquet' if filename.endswith('.parquet') else 'csv',
                'separator': separator,
            },
        },
    )
    assert dataset.status_code == 201, dataset.text
    with session() as db:
        job = db.get(Record, dataset.json()['operation']['id']).data
    with patch('studio.etl_execution.controlled_execute', execute):
        process_etl(job, 'dataset-refresh')
    detail = client.get(f'/api/v1/project-datasets/{dataset.json()["id"]}').json()
    assert detail['operation']['status'] == 'completed', detail
    return detail['currentVersion']
