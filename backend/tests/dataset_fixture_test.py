"""Create real project datasets through the connector/materialization contract."""

from pathlib import Path
from unittest.mock import patch

from datascript_fixture_test import execute_template, template_script
from studio.db import Record, now, session, update
from studio.etl_execution import process_etl


def materialize(client, project, name, content, separator=','):
    upload = client.post(
        f'/api/v1/projects/{project["id"]}/files/upload',
        files={
            'file': (
                Path(name).name,
                content.encode() if isinstance(content, str) else content,
            )
        },
    )
    assert upload.status_code == 201, upload.text
    script = template_script(
        client,
        project['id'],
        Path(name).name,
        {
            'mode': 'file',
            'source': {'fileId': upload.json()['id'], 'separator': separator},
        },
    )
    response = client.post(
        f'/api/v1/datascripts/{script["id"]}/runs',
        json={'revision': script['revision']},
    )
    assert response.status_code == 202, response.text
    with session() as db:
        record = db.get(Record, response.json()['id'])
        update(record, status='running', startedAt=now())
        job = record.data
    with patch(
        'studio.etl_execution.controlled_execute',
        lambda job, kind: execute_template(job),
    ):
        process_etl(job, 'datascript-run')
    detail = client.get(
        f'/api/v1/project-datasets/{job["output"]["projectDatasetId"]}'
    ).json()
    assert detail['operation']['status'] == 'completed', detail
    return detail['currentVersion']
