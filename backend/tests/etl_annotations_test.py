"""Annotation persistence and strict geometry validation."""

from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from studio.api import app
from studio.etl_schemas import EtlDefinition


def annotated():
    return {
        'version': 2,
        'layout': {'flowOrigins': {'source': {'x': -24, 'y': 56}}},
        'nodes': [{'id': 'source', 'operation': 'extract'}],
        'annotations': {
            'shapes': [
                {
                    'id': 'note',
                    'kind': 'rectangle',
                    'x': 10,
                    'y': 20,
                    'width': 100,
                    'height': 80,
                    'association': {'nodeId': 'source', 'offset': {'x': 10, 'y': 20}},
                }
            ],
            'connections': [
                {
                    'id': 'line',
                    'kind': 'curved-arrow',
                    'start': {'kind': 'node', 'id': 'source', 'port': 'right'},
                    'end': {'kind': 'shape', 'id': 'note', 'port': 'left'},
                    'control': {'x': 0, 'y': -50},
                }
            ],
        },
    }


def test_roundtrip_existing_etl_endpoints():
    client = TestClient(app)
    project = client.post('/api/v1/projects', json={'name': 'Annotations'}).json()
    try:
        payload = {'name': 'Annotated flow', 'definition': annotated()}
        response = client.post(f'/api/v1/projects/{project["id"]}/etls', json=payload)
        assert response.status_code == 201, response.text
        etl = response.json()
        assert (
            etl['definition']['annotations']['shapes'][0]['association']['nodeId']
            == 'source'
        )
        assert etl['definition']['layout'] == payload['definition']['layout']
        path = f'/api/v1/etls/{etl["id"]}'
        payload['definition']['annotations']['shapes'][0]['text'] = 'Documented'
        assert client.put(path, json=payload).status_code == 200
        assert (
            client.get(path).json()['definition']['annotations']['shapes'][0]['text']
            == 'Documented'
        )
    finally:
        client.delete(f'/api/v1/records/{project["id"]}')


def test_old_definitions_do_not_require_annotations():
    definition = EtlDefinition.model_validate({'version': 2, 'nodes': [], 'edges': []})
    assert definition.annotations is None
    assert definition.layout is None
    assert 'layout' not in definition.model_dump(exclude_unset=True)
    assert 'annotations' not in definition.model_dump(exclude_unset=True)


@pytest.mark.parametrize(
    'field,value',
    [
        ('x', float('nan')),
        ('y', float('inf')),
        ('width', 0),
        ('x', '1'),
        ('bold', 1),
        ('kind', 'chart'),
        ('orientation', True),
        ('association', {'nodeId': 'missing', 'offset': {'x': 0, 'y': 0}}),
        ('association', {'nodeId': 'source', 'offset': {'x': float('inf'), 'y': 0}}),
    ],
)
def test_invalid_shapes(field, value):
    data = annotated()
    data['annotations']['shapes'][0][field] = value
    with pytest.raises(ValidationError):
        EtlDefinition.model_validate(data)


@pytest.mark.parametrize(
    'endpoint',
    [
        {'kind': 'node', 'id': 'missing', 'port': 'top'},
        {'kind': 'shape', 'id': 'source', 'port': 'top'},
        {'kind': 'node', 'id': 'source', 'port': 'invalid'},
        {'x': float('nan'), 'y': 0},
    ],
)
def test_invalid_endpoints(endpoint):
    data = annotated()
    data['annotations']['connections'][0]['start'] = endpoint
    with pytest.raises(ValidationError):
        EtlDefinition.model_validate(data)


def test_duplicate_annotation_ids():
    data = annotated()
    data['annotations']['shapes'].append(deepcopy(data['annotations']['shapes'][0]))
    with pytest.raises(ValidationError):
        EtlDefinition.model_validate(data)


@pytest.mark.parametrize(
    'point',
    [{'x': float('nan'), 'y': 0}, {'x': 0, 'y': float('inf')}, {'x': '1', 'y': 0}],
)
def test_invalid_flow_origins(point):
    data = annotated()
    data['layout'] = {'flowOrigins': {'source': point}}
    with pytest.raises(ValidationError):
        EtlDefinition.model_validate(data)


def test_flow_origins_reference_existing_sources():
    data = annotated()
    data['layout'] = {'flowOrigins': {'source': {'x': -24, 'y': 56}}}
    assert EtlDefinition.model_validate(data).model_dump()['layout'] == data['layout']
    for node_id in ['missing', 'transform']:
        data['nodes'].append({'id': 'transform', 'operation': 'sort'})
        data['layout']['flowOrigins'] = {node_id: {'x': 0, 'y': 0}}
        with pytest.raises(ValidationError):
            EtlDefinition.model_validate(data)
        data['nodes'].pop()
