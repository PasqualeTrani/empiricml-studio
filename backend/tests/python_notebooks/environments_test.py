"""Environment requests validate trust boundaries before entering the worker queue."""

import pytest
from fastapi import HTTPException
from studio import project_environments as environments
from studio.db import Base, engine, insert, session, update


@pytest.fixture
def project():
    Base.metadata.create_all(engine)
    with session() as db:
        identifier = insert(db, 'project', {'name': 'Environment tests'})['id']
        record = environments.environment(db, identifier)
        update(
            record,
            operation={'id': 'initial', 'status': 'completed'},
            activeVersion='base',
        )
        return identifier


@pytest.mark.parametrize(
    'name,version',
    [
        ('x; whoami', None),
        ('https://host/pkg', None),
        ('../local', None),
        ('pkg', '1; rm'),
        ('-r', None),
        ('pip', None),
        ('EmpiricML', '1.0'),
    ],
)
def test_rejects_commands_paths_urls_and_base_changes(project, name, version):
    with pytest.raises(ValueError), session() as db:
        environments.request_operation(
            db, project, 'install', {'name': name, 'version': version}
        )


def test_queue_is_idempotent_and_candidate_requires_decision(project):
    with session() as db:
        first = environments.environment(db, project)
        assert first.id == environments.environment(db, project).id
        requested = environments.request_operation(
            db, project, 'install', {'name': 'seaborn', 'version': '0.13.2'}
        )
        operation = requested['operation']
        assert requested['activeVersion'] == 'base'
        assert operation['requestedPackages'] == ['seaborn==0.13.2']
    with pytest.raises(HTTPException), session() as db:
        environments.request_operation(db, project, 'reset')
    with session() as db:
        record = environments.environment(db, project)
        update(
            record,
            operation={
                **operation,
                'status': 'awaiting-confirmation',
                'candidate': 'new',
            },
        )
    with session() as db:
        result = environments.decide(db, project, operation['id'], False)
        assert result['activeVersion'] == 'base'
        assert result['operation']['status'] == 'cancelled'
