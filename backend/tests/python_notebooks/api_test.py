"""The public import/copy/export lifecycle preserves content without imported trust."""

import json

from fastapi.testclient import TestClient
from studio.api import app
from studio.db import Base, engine


def test_import_export_copy_rename_conflict_and_delete():
    Base.metadata.create_all(engine)
    client = TestClient(app)
    project = client.post('/api/v1/projects', json={'name': 'Notebook import'}).json()
    collection = f'/api/v1/projects/{project["id"]}/python-notebooks'
    document = {
        'nbformat': 4,
        'nbformat_minor': 5,
        'metadata': {},
        'cells': [
            {
                'id': 'imported',
                'cell_type': 'code',
                'source': 'raise RuntimeError("Do not execute imports")',
                'metadata': {'trusted': True},
                'execution_count': 1,
                'outputs': [
                    {'output_type': 'stream', 'name': 'stdout', 'text': 'saved'}
                ],
            }
        ],
    }
    try:
        response = client.post(
            collection + '/upload',
            files={'file': ('Imported.ipynb', json.dumps(document))},
        )
        assert response.status_code == 201
        path = '/api/v1/python-notebooks/' + response.json()['id']
        exported = client.get(path + '/export')
        assert 'attachment' in exported.headers['content-disposition']
        cell = exported.json()['cells'][0]
        assert 'trusted' not in cell['metadata']
        assert cell['source'] == document['cells'][0]['source']
        assert cell['outputs'] == document['cells'][0]['outputs']
        copied = client.post(path + '/copies', json={'title': 'Independent copy'})
        assert copied.status_code == 201
        renamed = client.put(path, json={'title': 'Renamed', 'revision': 1})
        assert renamed.status_code == 200
        assert (
            client.put(path, json={'title': 'Stale', 'revision': 1}).status_code == 409
        )
        assert client.delete(path).status_code == 204
        remaining = client.get(collection).json()
        assert [item['id'] for item in remaining] == [copied.json()['id']]
        assert all('cells' not in item for item in remaining)
    finally:
        client.delete('/api/v1/records/' + project['id'])
