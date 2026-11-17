"""Images retain immutable assets through undo, copy and Schema deletion."""

import io
import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete
from studio.api import app
from studio.db import Record, session
from studio.diagram_images import MAX_BYTES, asset_path, decode

client = TestClient(app)


@pytest.fixture(autouse=True)
def workspace():
    with session() as db:
        db.execute(delete(Record))


def image_bytes(format='PNG', **options):
    output = io.BytesIO()
    mode = 'RGB' if format == 'JPEG' else 'RGBA'
    Image.new(
        mode, (40, 20), (20, 40, 60) if mode == 'RGB' else (20, 40, 60, 100)
    ).save(output, format, **options)
    return output.getvalue()


def diagram():
    project = client.post('/api/v1/projects', json={'name': 'Images'}).json()
    return client.post(
        f'/api/v1/projects/{project["id"]}/diagrams', json={'title': 'Schema'}
    ).json()


def test_images_persist_copy_and_enforce_ownership():
    owner, foreign = diagram(), diagram()
    path = f'/api/v1/diagrams/{owner["id"]}'
    response = client.post(
        path + '/images', files={'file': ('Photo.PNG', image_bytes(), 'text/plain')}
    )
    assert response.status_code == 201, response.text
    asset = response.json()
    resource_path = asset_path(owner['id'], asset['id'])
    definition = {
        'version': 3,
        'shapes': [
            {
                'id': 'image',
                'kind': 'image',
                'assetId': asset['id'],
                'x': 0,
                'y': 0,
                'width': 40,
                'height': 20,
            }
        ],
        'connections': [],
    }
    saved = client.put(
        path, json={'title': 'Schema', 'revision': 1, 'definition': definition}
    )
    assert saved.status_code == 200, saved.text
    summary = client.get(f'/api/v1/projects/{owner["projectId"]}/diagrams').json()[0]
    definition_bytes = json.dumps(
        saved.json()['definition'], ensure_ascii=False
    ).encode('utf-8')
    assert summary['sizeBytes'] == len(definition_bytes) + resource_path.stat().st_size
    image = client.get(path + '/images/' + asset['id'])
    assert Image.open(io.BytesIO(image.content)).getpixel((0, 0)) == (20, 40, 60, 100)
    assert 'immutable' in image.headers['cache-control']
    foreign_path = f'/api/v1/diagrams/{foreign["id"]}'
    assert client.get(foreign_path + '/images/' + asset['id']).status_code == 404
    assert (
        client.put(
            foreign_path,
            json={'title': 'Other', 'revision': 1, 'definition': definition},
        ).status_code
        == 404
    )
    copied = client.post(
        path + '/copies', json={'title': 'Copy', 'definition': definition}
    ).json()
    copied_asset = copied['definition']['shapes'][0]['assetId']
    assert copied_asset != asset['id']
    assert (
        client.put(
            path,
            json={
                'title': 'Schema',
                'revision': 2,
                'definition': {'version': 3, 'shapes': [], 'connections': []},
            },
        ).status_code
        == 200
    )
    assert resource_path.exists()
    assert client.delete(f'/api/v1/records/{asset["id"]}').status_code == 409
    assert (
        client.put(
            path, json={'title': 'Schema', 'revision': 3, 'definition': definition}
        ).status_code
        == 200
    )
    assert client.delete(f'/api/v1/records/{owner["id"]}').status_code == 204
    assert not resource_path.exists()
    assert (
        client.get(f'/api/v1/diagrams/{copied["id"]}/images/{copied_asset}').content
        == image.content
    )


@pytest.mark.parametrize(
    'name,content,status',
    [
        ('image.gif', b'GIF89a', 422),
        ('image.jpg', b'corrupt', 422),
        ('image.png', b'x' * (MAX_BYTES + 1), 413),
    ],
)
def test_invalid_uploads(name, content, status):
    item = diagram()
    assert (
        client.post(
            f'/api/v1/diagrams/{item["id"]}/images', files={'file': (name, content)}
        ).status_code
        == status
    )


def test_actual_format_animation_pixels_and_exif():
    gif = io.BytesIO()
    Image.new('RGB', (2, 2)).save(gif, 'GIF')
    with pytest.raises(Exception, match='Only PNG'):
        decode('fake.png', gif.getvalue())
    animated = io.BytesIO()
    Image.new('RGBA', (2, 2)).save(
        animated, 'PNG', save_all=True, append_images=[Image.new('RGBA', (2, 2), 'red')]
    )
    with pytest.raises(Exception, match='Animated'):
        decode('animated.png', animated.getvalue())
    large = io.BytesIO()
    Image.new('1', (5001, 5000)).save(large, 'PNG')
    with pytest.raises(Exception, match='25 million'):
        decode('large.png', large.getvalue())
    exif = Image.Exif()
    exif[274] = 6
    content, width, height = decode('portrait.JpEg', image_bytes('JPEG', exif=exif))
    assert (width, height) == (20, 40)
    assert Image.open(io.BytesIO(content)).size == (20, 40)


def test_legacy_chart_contracts_are_retired_and_annotations_exclude_images():
    item = diagram()
    for route in ['charts', 'previews', 'schemas']:
        assert (
            client.post(f'/api/v1/diagrams/{item["id"]}/{route}', json={}).status_code
            == 404
        )
    from studio.etl_annotations import AnnotationShape

    with pytest.raises(ValueError):
        AnnotationShape(
            id='image', kind='image', assetId='asset', x=0, y=0, width=40, height=20
        )
