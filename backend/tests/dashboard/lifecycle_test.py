"""Dashboard lifecycle, revisions, snapshots and project isolation."""

import base64
import io
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import uuid4

import polars as pl
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete
from studio.api import app
from studio.db import DATA_DIR, Record, insert, session, update


@pytest.fixture
def workspace():
    with session() as db:
        db.execute(delete(Record))
        project = insert(db, 'project', {'name': 'Dashboard tests'})
        dataset = insert(
            db,
            'project-dataset',
            {'name': 'Measurements', 'origin': 'connector', 'source': {}},
            project['id'],
        )
        version = insert(
            db,
            'dataset',
            {
                'projectId': project['id'],
                'rows': 3,
                'columns': [
                    {'name': 'x', 'type': 'Float64'},
                    {'name': 'category', 'type': 'String'},
                ],
            },
            dataset['id'],
        )
        db.flush()
        update(db.get(Record, dataset['id']), currentVersionId=version['id'])
        path = DATA_DIR / 'datasets' / f'{version["id"]}.parquet'
        path.parent.mkdir(exist_ok=True)
        pl.DataFrame({'x': [1.0, 2.0, 3.0], 'category': ['a', 'a', 'b']}).write_parquet(
            path
        )
    with TestClient(app) as client:
        yield client, project['id'], dataset['id'], version['id']
    path.unlink(missing_ok=True)


def create(workspace):
    client, project, dataset, _ = workspace
    response = client.post(
        f'/api/v1/projects/{project}/dashboards',
        json={'title': 'Dashboard', 'datasetIds': [dataset]},
    )
    assert response.status_code == 201, response.text
    return response.json()


def save(client, item, **values):
    return client.put(
        f'/api/v1/dashboards/{item["id"]}',
        json={
            'title': item['title'],
            'draft': item['draft'],
            'revision': item['revision'],
            'mutationId': uuid4().hex,
            **values,
        },
    )


def configured(workspace):
    client, _, dataset, _ = workspace
    item = create(workspace)
    item['draft']['pages'][0]['items'] = [
        {
            'id': 'kpi',
            'kind': 'kpi',
            'datasetId': dataset,
            'query': {'measures': [{'column': 'x', 'aggregation': 'mean'}]},
        }
    ]
    response = save(client, item)
    assert response.status_code == 200, response.text
    return response.json()


def test_creation_summaries_queries_publish_and_draft_are_independent(workspace):
    client, project, dataset, version = workspace
    item = configured(workspace)
    identifier = item['id']
    summary = client.get(f'/api/v1/projects/{project}/dashboards').json()[0]
    assert 'draft' not in summary and 'published' not in summary
    assert summary['datasetIds'] == [dataset]
    assert summary['pageCount'] == 1
    assert identifier not in client.get('/api/v1/projects').text
    batch = {
        'definition': item['draft'],
        'pageId': item['draft']['pages'][0]['id'],
        'versions': {dataset: version},
    }
    response = client.post(f'/api/v1/dashboards/{identifier}/query', json=batch)
    assert response.status_code == 200, response.text
    assert response.json()['kpi']['data']['value'] == 2
    publication = client.post(
        f'/api/v1/dashboards/{identifier}/publish',
        json={'revision': item['revision'], 'mutationId': 'publish'},
    )
    assert publication.status_code == 200, publication.text
    published = publication.json()
    published['draft']['pages'][0]['items'][0]['query']['measures'][0][
        'aggregation'
    ] = 'sum'
    updated = save(client, published).json()
    assert (
        updated['published']['pages'][0]['items'][0]['query']['measures'][0][
            'aggregation'
        ]
        == 'mean'
    )
    assert client.delete(f'/api/v1/records/{dataset}').status_code == 409
    assert client.delete(f'/api/v1/records/{project}').status_code == 204
    assert client.get(f'/api/v1/dashboards/{identifier}').status_code == 404


def test_revision_races_idempotent_retries_and_no_silent_overwrite(workspace):
    client, *_ = workspace
    item = create(workspace)
    path = f'/api/v1/dashboards/{item["id"]}'
    body = {
        'title': 'Saved',
        'draft': item['draft'],
        'revision': 1,
        'mutationId': 'same-request',
    }
    first = client.put(path, json=body)
    assert first.status_code == 200
    assert client.put(path, json=body).json() == first.json()
    assert client.put(path, json={**body, 'title': 'Changed'}).status_code == 409
    item = first.json()
    with ThreadPoolExecutor(2) as pool:
        statuses = list(
            pool.map(
                lambda title: save(client, item, title=title).status_code,
                ['One', 'Two'],
            )
        )
    assert sorted(statuses) == [200, 409]


def test_project_version_and_removal_boundaries(workspace):
    client, _, dataset, version = workspace
    item = configured(workspace)
    with session() as db:
        other = insert(db, 'project', {'name': 'Other'})
        foreign = insert(
            db,
            'project-dataset',
            {'name': 'Foreign', 'currentVersionId': version},
            other['id'],
        )
    assert (
        client.post(
            f'/api/v1/projects/{other["id"]}/dashboards',
            json={'title': 'Foreign', 'datasetIds': [dataset]},
        ).status_code
        == 422
    )
    assert client.get(f'/api/v1/projects/{other["id"]}/dashboards').json() == []
    invalid = deepcopy(item['draft'])
    invalid['datasetIds'] = [foreign['id']]
    assert save(client, item, draft=invalid).status_code == 422
    body = {
        'definition': item['draft'],
        'pageId': item['draft']['pages'][0]['id'],
        'versions': {dataset: 'missing'},
    }
    assert (
        client.post(f'/api/v1/dashboards/{item["id"]}/query', json=body).status_code
        == 404
    )
    body['versions'] = {dataset: version}
    body['path'] = '/etc/passwd'
    assert (
        client.post(f'/api/v1/dashboards/{item["id"]}/query', json=body).status_code
        == 422
    )


def test_incomplete_draft_and_invalid_layout(workspace):
    client, *_ = workspace
    item = create(workspace)
    item['draft']['pages'][0]['items'] = [{'id': 'incomplete', 'kind': 'scatter'}]
    saved = save(client, item)
    assert saved.status_code == 200
    result = client.post(
        f'/api/v1/dashboards/{item["id"]}/publish',
        json={'revision': 2, 'mutationId': 'p'},
    )
    assert result.status_code == 422
    item = saved.json()
    item['draft']['pages'][0]['items'][0]['layout']['x'] = 23
    assert save(client, item).status_code == 422


def test_images_are_owned_protected_and_copied_independently(workspace):
    client, *_ = workspace
    item = create(workspace)
    content = io.BytesIO()
    Image.new('RGB', (5, 3)).save(content, format='JPEG')
    response = client.post(
        f'/api/v1/dashboards/{item["id"]}/images',
        files={'file': ('image.jpg', content.getvalue(), 'image/jpeg')},
    )
    assert response.status_code == 201, response.text
    asset = response.json()
    item['draft']['pages'][0]['items'] = [
        {'id': 'image', 'kind': 'image', 'assetId': asset['id']}
    ]
    item = save(client, item).json()
    copy = client.post(
        f'/api/v1/dashboards/{item["id"]}/copies',
        json={'title': 'Copy', 'definition': item['draft']},
    )
    assert copy.status_code == 201, copy.text
    copied = copy.json()
    new_image = copied['draft']['pages'][0]['items'][0]
    assert (
        new_image['id'] != 'image'
        and new_image['assetId'] != asset['id']
        and copied['published'] is None
    )
    assert client.delete(f'/api/v1/records/{asset["id"]}').status_code == 409
    assert (
        client.get(
            f'/api/v1/dashboards/{copied["id"]}/images/{asset["id"]}'
        ).status_code
        == 422
    )
    assert client.delete(f'/api/v1/records/{item["id"]}').status_code == 204
    assert (
        client.get(
            f'/api/v1/dashboards/{copied["id"]}/images/{new_image["assetId"]}'
        ).status_code
        == 200
    )


def test_empty_version_and_changed_schema_keep_old_session_valid(workspace):
    client, _, dataset, old = workspace
    item = configured(workspace)
    with session() as db:
        version = insert(
            db,
            'dataset',
            {'rows': 0, 'columns': [{'name': 'new', 'type': 'Int64'}]},
            dataset,
        )
        db.flush()
        update(db.get(Record, dataset), currentVersionId=version['id'])
        path = DATA_DIR / 'datasets' / f'{version["id"]}.parquet'
        pl.DataFrame(schema={'new': pl.Int64}).write_parquet(path)
    body = {
        'definition': item['draft'],
        'pageId': item['draft']['pages'][0]['id'],
        'versions': {dataset: old},
    }
    assert (
        client.post(f'/api/v1/dashboards/{item["id"]}/query', json=body).json()['kpi'][
            'data'
        ]['value']
        == 2
    )
    body['versions'] = {dataset: version['id']}
    assert (
        'error'
        in client.post(f'/api/v1/dashboards/{item["id"]}/query', json=body).json()[
            'kpi'
        ]
    )
    assert create(workspace)['draft']['datasetIds'] == [dataset]
    path.unlink()


def test_publish_retry_is_idempotent_and_validates_unused_formulas(workspace):
    client, _, dataset, _ = workspace
    item = create(workspace)
    item['draft']['formulas'] = [
        {
            'datasetId': dataset,
            'name': 'invalid',
            'expression': 'col("removed")',
            'kind': 'row',
        }
    ]
    item = save(client, item).json()
    path = f'/api/v1/dashboards/{item["id"]}/publish'
    assert (
        client.post(
            path, json={'revision': item['revision'], 'mutationId': 'invalid'}
        ).status_code
        == 422
    )
    item['draft']['formulas'] = []
    item = save(client, item).json()
    body = {'revision': item['revision'], 'mutationId': 'stable-publication'}
    first = client.post(path, json=body)
    assert first.status_code == 200
    assert client.post(path, json=body).json() == first.json()


def test_corrupt_png_is_rejected_without_server_error(workspace):
    client, *_ = workspace
    item = create(workspace)
    content = base64.b64decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
    )
    response = client.post(
        f'/api/v1/dashboards/{item["id"]}/images',
        files={'file': ('broken.png', content, 'image/png')},
    )
    assert response.status_code == 422
    assert 'Invalid image' in response.json()['detail']


def test_filter_choices_saved_filters_formulas_and_invalid_references(workspace):
    client, _, dataset, version = workspace
    dashboard = configured(workspace)
    definition = dashboard['draft']
    page = definition['pages'][0]
    page['items'].append(
        {
            'id': 'filter',
            'kind': 'filter',
            'datasetId': dataset,
            'layout': {'x': 8, 'y': 0, 'w': 8, 'h': 10},
            'filter': {'column': 'category', 'op': 'in'},
        }
    )
    payload = {
        'definition': definition,
        'pageId': page['id'],
        'versions': {dataset: version},
        'itemId': 'filter',
    }
    url = f'/api/v1/dashboards/{dashboard["id"]}/filter-values'
    response = client.post(url, json=payload)
    assert response.status_code == 200, response.text
    assert response.json() == {'values': ['a', 'b'], 'hasMore': False}
    assert client.post(url, json={**payload, 'search': 'b'}).json()['values'] == ['b']
    definition['filters'] = [
        {'datasetId': dataset, 'column': 'x', 'op': 'range', 'values': [2, 2]}
    ]
    assert client.post(url, json=payload).json()['values'] == ['a']
    definition['formulas'] = [
        {
            'datasetId': dataset,
            'name': 'double',
            'expression': 'col("x") * 2',
            'kind': 'row',
        }
    ]
    page['items'][1]['filter']['column'] = 'double'
    assert client.post(url, json=payload).json()['values'] == [4.0]
    page['items'][1]['filter']['column'] = 'removed'
    assert client.post(url, json=payload).status_code == 422
    assert client.post(url, json={**payload, 'pageId': 'foreign'}).status_code == 422
    assert client.post(url, json={**payload, 'itemId': 'kpi'}).status_code == 422
    assert client.post(
        url, json={**payload, 'versions': {dataset: 'foreign'}}
    ).status_code in {404, 422}


def test_filter_display_defaults_and_roundtrips_without_changing_query_filters(
    workspace,
):
    client, _, dataset, _ = workspace
    item = create(workspace)
    item['draft']['pages'][0]['items'] = [
        {
            'id': 'filter',
            'kind': 'filter',
            'datasetId': dataset,
            'filter': {'column': 'category', 'op': 'in'},
        }
    ]
    item = save(client, item).json()
    config = item['draft']['pages'][0]['items'][0]['filter']
    assert config['display'] == 'dropdown'
    config['display'] = 'buttons'
    item = save(client, item).json()
    assert item['draft']['pages'][0]['items'][0]['filter']['display'] == 'buttons'
    item['draft']['pages'][0]['items'][0]['filter']['display'] = 'unsupported'
    assert save(client, item).status_code == 422
