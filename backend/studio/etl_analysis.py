"""Read-only, partial graph schema analysis using the execution compiler's operations."""

from copy import deepcopy
from uuid import uuid4

import polars as pl
from fastapi import HTTPException
from studio.dataset_paths import dataset_path
from studio.etl_graph import node_inputs
from studio.etl_transforms import transform
from studio.etl_validation import validate_node
from studio.records import require


def schema_snapshot(db, project_id, definition):
    datasets, issues, models = {}, {}, {}
    for node in definition['nodes']:
        if node['operation'] == 'pipeline':
            selected, issue = model_snapshot(
                db, project_id, node['parameters'].get('pipelineId', '')
            )
            if issue:
                issues[node['id']] = issue
            else:
                models[node['id']] = selected
        if node['operation'] != 'extract':
            continue
        identifier = node['parameters'].get('datasetId')
        version, issue = source_snapshot(
            db, project_id, identifier, node['parameters'].get('readMode', 'latest')
        )
        if issue:
            issues[node['id']] = issue
        else:
            datasets[node['id']] = version
    return {
        'id': str(uuid4()),
        'configuration': {'definition': definition},
        'connectors': {},
        'datasets': datasets,
        'issues': issues,
        'models': models,
    }


def model_snapshot(db, project_id, identifier):
    from studio.pipelines.inference import selection

    try:
        return selection(db, project_id, identifier), None
    except ValueError as error:
        if str(error) == 'Pipeline belongs to another project':
            raise
        return None, str(error)
    except HTTPException as error:
        if error.status_code != 404:
            raise
        return None, 'Pipeline or successful training unavailable'


def source_snapshot(db, project_id, identifier, mode='latest'):
    if not isinstance(identifier, str) or not identifier:
        return None, 'datasetId: select a dataset'
    try:
        from studio.dataset_settings import DatasetSelection
        from studio.project_datasets import snapshot

        version = snapshot(
            db, project_id, DatasetSelection(projectDatasetId=identifier, readMode=mode)
        )
    except ValueError as error:
        if str(error) == 'Dataset belongs to another project':
            raise
        return None, str(error)
    except HTTPException as error:
        if error.status_code != 404:
            raise
        return None, 'Dataset or current version unavailable'
    return version, None if version else 'Dataset has no ready version'


def source_version(db, project_id, identifier):
    record = require(db, identifier, 'project-dataset')
    if record.parent_id != project_id:
        raise ValueError('Dataset belongs to another project')
    version_id = record.data.get('currentVersionId')
    if not version_id:
        return None
    version = require(db, version_id, 'dataset')
    if version.parent_id != identifier:
        raise ValueError('Dataset version belongs to another dataset')
    return deepcopy(version.data)


class SchemaAnalysis:
    """Resolve independent branches and retain inputs when a node cannot compile."""

    def __init__(self, definition, datasets, issues):
        self.nodes = {node['id']: node for node in definition['nodes']}
        self.incoming = {identifier: [] for identifier in self.nodes}
        for edge in definition['edges']:
            if edge['target'] in self.incoming:
                self.incoming[edge['target']].append(edge)
        self.datasets = datasets
        self.issues = issues
        self.results = {}
        self.frames = {}
        self.visiting = set()

    def visit(self, identifier):
        from studio.etl_execution import columns

        if (
            identifier in self.results
            or identifier in self.visiting
            or identifier not in self.nodes
        ):
            return
        self.visiting.add(identifier)
        edges = self.incoming[identifier]
        for edge in edges:
            self.visit(edge['source'])
        inputs = [
            {
                'source': edge['source'],
                'port': edge['port'],
                'columns': self.results.get(edge['source'], {}).get('output'),
            }
            for edge in edges
        ]
        result = {'inputs': inputs, 'output': None, 'issue': None}
        try:
            frame = self.compile_node(identifier)
            result['output'] = columns(frame.collect_schema())
            self.frames[identifier] = frame
        except Exception as error:
            result['issue'] = str(error)
        self.results[identifier] = result
        self.visiting.remove(identifier)

    def compile_node(self, identifier):
        node = self.nodes[identifier]
        sources = node_inputs(node, self.incoming[identifier])
        if any(source in self.visiting for source in sources):
            raise ValueError('edges: cycle detected')
        if any(source not in self.frames for source in sources):
            raise ValueError('inputs: upstream schema unavailable')
        if self.issues.get(identifier):
            raise ValueError(self.issues[identifier])
        if node.get('configured', True) is False:
            raise ValueError('Node needs configuration')
        if node['operation'] == 'extract':
            if set(node['parameters']) - {'datasetId', 'readMode'}:
                raise ValueError('Extract requires only datasetId')
            record = (
                self.datasets.get(identifier)
                or self.datasets[node['parameters']['datasetId']]
            )
            return pl.scan_parquet(dataset_path(record))
        validate_node(node)
        if node['operation'] == 'pipeline':
            from studio.pipelines.inference import output_schema

            return output_schema(self.frames[sources[0]], node['parameters'])
        return transform(
            node['operation'], [self.frames[key] for key in sources], node['parameters']
        )


def analyze_graph(definition, datasets, issues=None):
    analysis = SchemaAnalysis(definition, datasets, issues or {})
    for identifier in analysis.nodes:
        analysis.visit(identifier)
    return {
        'inputVersions': {key: value['id'] for key, value in datasets.items()},
        'nodes': analysis.results,
    }
