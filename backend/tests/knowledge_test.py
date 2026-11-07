"""Knowledge persistence, project isolation and geometry trust boundaries."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from studio.api import app
from studio.db import Record, session

client = TestClient(app)


@pytest.fixture(autouse=True)
def workspace():
    with session() as db:
        db.execute(delete(Record))


def project():
    return client.post('/api/v1/projects', json={'name': 'Knowledge'}).json()['id']


def create(project_id, kind='documents', **values):
    response = client.post(
        f'/api/v1/projects/{project_id}/{kind}', json={'title': 'Notes', **values}
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize(
    'kind,content',
    [
        ('documents', {'markdown': '# Résumé 🧪'}),
        ('diagrams', {'definition': {'version': 1, 'shapes': [], 'connections': []}}),
    ],
)
def test_crud_isolation_cascade_and_polling(kind, content):
    owner, other = project(), project()
    item = create(owner, kind, **content)
    path = f'/api/v1/{kind}/{item["id"]}'
    assert client.get(path).json() == item
    assert client.get(f'/api/v1/projects/{other}/{kind}').json() == []
    summaries = client.get(f'/api/v1/projects/{owner}/{kind}').json()
    assert len(summaries) == 1
    assert not set(content) & summaries[0].keys()
    assert item['id'] not in client.get('/api/v1/projects').text
    updated = client.put(path, json={'title': 'Updated', **content, 'revision': 1})
    assert updated.status_code == 200
    assert updated.json()['revision'] == 2
    stale = client.put(path, json={'title': 'Stale', **content, 'revision': 1})
    assert stale.status_code == 409
    assert client.get(path).json()['title'] == 'Updated'
    assert client.delete(f'/api/v1/records/{owner}').status_code == 204
    assert client.get(path).status_code == 404


def test_concurrent_revision_updates_have_one_winner():
    item = create(project())
    path = f'/api/v1/documents/{item["id"]}'

    def save(title):
        return client.put(path, json={'title': title, 'revision': 1}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(save, ['First', 'Second'])) == [200, 409]


def shape(**values):
    return {
        'id': 'shape',
        'kind': 'rectangle',
        'x': 0,
        'y': 0,
        'width': 100,
        'height': 80,
        **values,
    }


def connection(**values):
    return {
        'id': 'edge',
        'kind': 'curved-arrow',
        'start': {'shapeId': 'shape', 'port': 'right'},
        'end': {'x': 200, 'y': 50},
        'control': {'x': 150, 'y': -80},
        **values,
    }


@pytest.mark.parametrize(
    'definition',
    [
        {'shapes': [shape(width=0)]},
        {'shapes': [shape(x='0')]},
        {'shapes': [shape(x=True)]},
        {'shapes': [shape(color='#FFFFFF')]},
        {'shapes': [shape(), shape()]},
        {'shapes': [shape(kind='circle')]},
        {'shapes': [shape(orientation=45)]},
        {'shapes': [shape()], 'connections': [connection(id='shape')]},
        {'shapes': [], 'connections': [connection()]},
        {'shapes': [shape(kind='text')], 'connections': [connection()]},
        {
            'shapes': [shape()],
            'connections': [connection(start={'shapeId': 'shape', 'port': 'center'})],
        },
        {'version': 4},
        {'version': True},
        {'shapes': [shape(orientation=False)]},
        {'shapes': [shape(bold='yes')]},
        {'shapes': [shape(italic=1)]},
        {'shapes': [shape(strikethrough='false')]},
    ],
)
def test_invalid_geometry(definition):
    response = client.post(
        f'/api/v1/projects/{project()}/diagrams',
        json={'title': 'Invalid', 'definition': definition},
    )
    assert response.status_code == 422, response.text


def test_valid_geometry_roundtrip_and_resource_deletion():
    item = create(
        project(),
        'diagrams',
        definition={
            'version': 1,
            'shapes': [shape(bold=True, italic=True, strikethrough=True)],
            'connections': [connection()],
        },
    )
    saved_shape = item['definition']['shapes'][0]
    assert saved_shape['bold'] is True
    assert saved_shape['italic'] is True
    assert saved_shape['strikethrough'] is True
    assert item['definition']['connections'][0]['start']['shapeId'] == 'shape'
    assert client.delete(f'/api/v1/records/{item["id"]}').status_code == 204
    assert client.get(f'/api/v1/diagrams/{item["id"]}').status_code == 404


def test_missing_parent_and_wrong_kind():
    assert (
        client.post(
            '/api/v1/projects/missing/documents', json={'title': 'Missing'}
        ).status_code
        == 404
    )
    item = create(project())
    assert client.get(f'/api/v1/diagrams/{item["id"]}').status_code == 404
    assert (
        client.put(
            f'/api/v1/documents/{item["id"]}', json={'title': '', 'revision': 1}
        ).status_code
        == 422
    )


@pytest.mark.parametrize('coordinate', [float('nan'), float('inf'), float('-inf')])
def test_nonfinite_coordinates_never_enter_persistence(coordinate):
    from studio.knowledge_schemas import DiagramDefinition

    with pytest.raises(ValueError, match='finite'):
        DiagramDefinition.model_validate({'shapes': [shape(x=coordinate)]})


@pytest.mark.parametrize(
    'content',
    [
        b'',
        b'Plain text',
        'Unicode 🧪'.encode(),
        b'```python\nprint(1)\n```',
        b'a' * 2_000_000,
    ],
    ids=['empty', 'plain', 'unicode', 'code', 'limit'],
)
def test_markdown_upload_preserves_text(content):
    owner = project()
    response = client.post(
        f'/api/v1/projects/{owner}/documents/upload',
        files={'file': ('Notes.MD', content, 'application/octet-stream')},
    )
    assert response.status_code == 201, response.text
    assert response.json()['markdown'] == content.decode('utf-8')
    assert response.json()['title'] == 'Notes'


@pytest.mark.parametrize(
    'filename,content',
    [
        ('notes.txt', b'text'),
        ('notes.md', b'\xff'),
        ('notes.md', b'hello\x00world'),
        ('notes.md', b'\x1b[0m'),
        ('notes.md', b'%PDF-1.7'),
        ('notes.md', b'{\\rtf1 text}'),
        ('notes.md', b'PK\x03\x04zip'),
        ('notes.md', b'a' * 2_000_001),
    ],
    ids=['extension', 'utf8', 'nul', 'control', 'pdf', 'rtf', 'zip', 'size'],
)
def test_invalid_upload_creates_nothing(filename, content):
    owner = project()
    response = client.post(
        f'/api/v1/projects/{owner}/documents/upload',
        files={'file': (filename, content, 'text/markdown')},
    )
    assert response.status_code == 422, response.text
    assert client.get(f'/api/v1/projects/{owner}/documents').json() == []
