"""Create only disposable test records and wait for the real environment worker."""

import os
import time

from studio.db import Base, engine, insert, session
from studio.project_environments import environment
from studio.python_notebooks import create

if not os.environ['STUDIO_NOTEBOOK_INSTANCE'].startswith('studio-jupyter-test-'):
    raise RuntimeError('Seed requires an isolated notebook test instance')
Base.metadata.create_all(engine)
with session() as db:
    project = insert(db, 'project', {'name': 'Jupyter runtime tests'})
    create(db, project['id'], 'Analysis')
    environment(db, project['id'])
for _ in range(1200):
    with session() as db:
        state = environment(db, project['id']).data
    if state['operation']['status'] == 'failed':
        raise RuntimeError(state['operation']['error'])
    if state['activeVersion']:
        break
    time.sleep(1)
else:
    raise RuntimeError('Project environment preparation timed out')
print('Project environment ready', flush=True)
