"""Copies preserve published data while isolating ownership and execution state."""

from concurrent.futures import ThreadPoolExecutor

import polars as pl
import pytest
from dataset_partitions_test import generation, output
from etl_workspace_test import client, created
from etl_workspace_test import workspace as workspace
from studio.dataset_paths import dataset_path
from studio.db import session, update
from studio.project_files import file_path
from studio.records import records, require


def test_dataset_copy_owns_producer_partitions_and_disabled_schedule():
    project, identifier = output('version')
    generation(identifier, [1, 2])
    generation(identifier, [3])
    with session() as db:
        original = require(db, identifier)
        update(
            original,
            datasetSettings={**original.data['datasetSettings'], 'cron': '* * * * *'},
        )
        before = original.data
    copied = created(f'/project-datasets/{identifier}/copies', {})
    assert copied['name'] == 'Partition data Copia'
    assert copied['projectId'] == project
    assert copied['source'] != before['source']
    assert copied['datasetSettings']['cron'] is None
    assert copied['nextRunAt'] is None
    assert copied['createdAt'] > before['createdAt']
    assert copied['dataUpdatedAt'] == before['dataUpdatedAt']
    assert copied['sizeBytes'] == sum(p['sizeBytes'] for p in before['partitions'])
    for left, right in zip(before['partitions'], copied['partitions']):
        assert left['path'] != right['path']
        assert left['versionId'] != right['versionId']
        assert left['createdAt'] == right['createdAt']
        assert left['logicalPath'] == right['logicalPath']
        assert dataset_path(left).read_bytes() == dataset_path(right).read_bytes()
        assert dataset_path(left).stat().st_ino != dataset_path(right).stat().st_ino
    with session() as db:
        assert not records(db, 'datascript-run', copied['source']['datascriptId'])
        assert (
            require(db, copied['source']['datascriptId']).data['outputDatasetId']
            == copied['id']
        )
    generation(identifier, [9])
    assert client.delete(f'/api/v1/records/{identifier}').status_code == 204
    assert pl.read_parquet(dataset_path(copied['partitions'][0]))[
        'value'
    ].to_list() == [1, 2]


def test_etl_copy_has_empty_output_and_preserves_input_references():
    project, identifier = output()
    etl = created(
        f'/projects/{project}/etls',
        {
            'name': 'Pipeline',
            'description': 'Saved definition',
            'datasetSettings': {'partitionMode': 'version', 'cron': '0 0 * * *'},
            'definition': {
                'version': 2,
                'nodes': [
                    {
                        'id': 'source',
                        'operation': 'extract',
                        'parameters': {'datasetId': identifier},
                    }
                ],
                'edges': [],
                'output': 'source',
            },
        },
    )
    copied = created(f'/etls/{etl["id"]}/copies', {})
    assert copied['definition'] == etl['definition']
    assert copied['latestDatasetId'] is None
    assert copied['outputDatasetId'] != etl['outputDatasetId']
    dataset = client.get(f'/api/v1/project-datasets/{copied["outputDatasetId"]}').json()
    assert dataset['partitions'] == []
    assert dataset['currentVersionId'] is None
    assert dataset['datasetSettings'] == {
        'partitionMode': 'version',
        'granularity': 'day',
        'cron': None,
    }


def test_failed_file_copy_rolls_back_all_metadata_and_bytes(monkeypatch):
    project, identifier = output('version')
    generation(identifier, [1])
    generation(identifier, [2])
    with session() as db:
        before = {r.id for r in records(db, 'project-dataset', project)}
        original_paths = [
            dataset_path(p) for p in require(db, identifier).data['partitions']
        ]
    from studio import resource_copies

    real_copy = resource_copies.copy_file
    paths = []

    def fail_second(db, source, destination):
        paths.append(destination)
        real_copy(db, source, destination)
        if len(paths) == 2:
            raise OSError('No space left on device')

    monkeypatch.setattr(resource_copies, 'copy_file', fail_second)
    with pytest.raises(OSError, match='No space'):
        client.post(f'/api/v1/project-datasets/{identifier}/copies')
    with session() as db:
        assert {r.id for r in records(db, 'project-dataset', project)} == before
        assert len(records(db, 'datascript', project)) == 1
    assert all(path.exists() for path in original_paths)
    assert all(not path.exists() for path in paths)


def test_concurrent_copies_have_unique_names_and_files():
    project = created('/projects', {'name': 'Attachments'})
    uploaded = client.post(
        f'/api/v1/projects/{project["id"]}/files/upload',
        files={'file': ('data.csv', b'a\n1\n', 'text/csv')},
    ).json()
    with ThreadPoolExecutor(max_workers=2) as pool:
        copies = list(
            pool.map(lambda _: created(f'/files/{uploaded["id"]}/copies', {}), range(2))
        )
    assert len({r['name'] for r in copies}) == 2
    assert all(r['name'].endswith('.csv') for r in copies)
    client.delete(f'/api/v1/records/{uploaded["id"]}')
    assert all(file_path(r['id']).read_bytes() == b'a\n1\n' for r in copies)


def test_document_summary_counts_utf8_and_copy_names():
    project = created('/projects', {'name': 'Documents'})
    doc = created(
        f'/projects/{project["id"]}/documents', {'title': 'Notes', 'markdown': '# Café'}
    )
    copied = created(f'/documents/{doc["id"]}/copies', {})
    assert copied['markdown'] == doc['markdown']
    summaries = client.get(f'/api/v1/projects/{project["id"]}/documents').json()
    assert all(r['sizeBytes'] == len('# Café'.encode()) for r in summaries)


def test_dashboard_description_defaults_saves_and_copies():
    project, identifier = output()
    generation(identifier, [1])
    dashboard = created(
        f'/projects/{project}/dashboards',
        {'title': 'Overview', 'datasetIds': [identifier]},
    )
    assert dashboard['description'] == ''
    saved = client.put(
        f'/api/v1/dashboards/{dashboard["id"]}',
        json={
            'title': dashboard['title'],
            'description': 'All measurements',
            'draft': dashboard['draft'],
            'revision': 1,
            'mutationId': 'description',
        },
    )
    assert saved.status_code == 200, saved.text
    response = client.post(f'/api/v1/dashboards/{dashboard["id"]}/copies')
    assert response.status_code == 201, response.text
    copy = response.json()
    assert copy['description'] == 'All measurements'
    assert copy['title'] == 'Overview Copia'
    summaries = client.get(f'/api/v1/projects/{project}/dashboards').json()
    assert all(row['description'] == 'All measurements' for row in summaries)


def test_copy_revalidates_same_project_inputs():
    project, identifier = output()
    foreign = created('/projects', {'name': 'Foreign inputs'})
    file = client.post(
        f'/api/v1/projects/{foreign["id"]}/files/upload',
        files={'file': ('data.csv', b'a\n1', 'text/csv')},
    ).json()
    with session() as db:
        producer = require(db, require(db, identifier).data['source']['datascriptId'])
        update(producer, files={'foreign': file['id']})
    result = client.post(f'/api/v1/project-datasets/{identifier}/copies')
    assert result.status_code == 422
    with session() as db:
        assert len(records(db, 'project-dataset', project)) == 1


def test_preview_rejects_superseded_versions():
    _, identifier = output()
    old = generation(identifier, [1])
    generation(identifier, [2])
    assert (
        client.get(
            f'/api/v1/project-datasets/{identifier}/preview',
            params={'versionId': old['id']},
        ).status_code
        == 404
    )
