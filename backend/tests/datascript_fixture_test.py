"""Fast adapter fixtures; real Python execution is covered by the container suite."""

import ast

from studio.datascripts.broker import read
from studio.db import session, update
from studio.etl_execution import materialize_output
from studio.project_environments import environment


def ready_environment(project_id):
    with session() as db:
        update(
            environment(db, project_id),
            activeVersion='fixture-version',
            operation={'id': 'fixture', 'status': 'completed', 'error': None},
        )


def template_script(client, project_id, name, source):
    ready_environment(project_id)
    template = client.post(
        f'/api/v1/projects/{project_id}/datascript-template', json=source
    )
    assert template.status_code == 200, template.text
    response = client.post(
        f'/api/v1/projects/{project_id}/datascripts',
        json={
            'name': name,
            **template.json(),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def execute_template(job):
    tree = ast.parse(job['configuration']['code'])
    function = next(
        node
        for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name == 'main'
    )
    call = function.body[0].value
    args = [ast.literal_eval(item) for item in call.args]
    alias = args[0]
    method = {
        'read_file': 'file',
        'read_sql': 'sql',
        'read_project_file': 'project_file',
    }[call.func.id]
    params = {item.arg: ast.literal_eval(item.value) for item in call.keywords}
    if method != 'project_file':
        params['path' if method == 'file' else 'query'] = args[1]
    frame = read(job, {'connection': alias, 'method': method, 'parameters': params})
    result = materialize_output(frame, job, 'datascript-run')
    result['provenance']['datascriptId'] = job['configuration']['id']
    return result


def editable(script):
    return {
        key: script[key]
        for key in (
            'name',
            'description',
            'code',
            'connections',
            'files',
            'mode',
            'source',
            'lastTemplate',
            'revision',
        )
    }
