"""Freeze and validate recursive refresh DAGs, including prediction producers."""

from copy import deepcopy

from studio.automation_schemas import DependencyNode
from studio.etl_graph import graph_order, node_inputs
from studio.etl_validation import validate_node
from studio.records import require


def execution_definition(definition):
    return {
        'version': definition['version'],
        'nodes': [
            {
                key: value
                for key, value in node.items()
                if key not in {'position', 'label'}
            }
            for node in definition['nodes']
        ],
        'edges': definition['edges'],
        'output': definition['output'],
    }


class GraphBuilder:
    def __init__(self, db, project_id, frozen=None):
        self.db = db
        self.project_id = project_id
        self.frozen = frozen or {}
        self.nodes = {}
        self.visiting = set()

    def resource(self, identifier, kind):
        record = require(self.db, identifier, kind)
        if record.parent_id != self.project_id:
            raise ValueError('Dependency belongs to another project')
        return deepcopy(self.frozen.get(identifier, record.data))

    def visit(self, kind, identifier):
        key = f'{kind}:{identifier}'
        if key in self.visiting:
            raise ValueError('Dependency cycle detected')
        if key in self.nodes:
            return key
        self.visiting.add(key)
        if kind == 'etl':
            config = self.resource(identifier, 'etl')
            validate_definition(config['definition'])
            dependencies = list(
                dict.fromkeys(
                    self.visit('source', node['parameters']['datasetId'])
                    for node in config['definition']['nodes']
                    if node['operation'] == 'extract'
                )
            )
        elif kind == 'source':
            config = self.resource(identifier, 'project-dataset')
            dependencies = self.source_dependencies(config)
        else:
            config = self.resource(identifier, 'deployment')
            if config['status'] not in {'active', 'initializing'}:
                raise ValueError('Prediction producer is unavailable')
            dependencies = [self.visit('etl', config['inferenceEtlId'])]
        self.visiting.remove(key)
        self.nodes[key] = DependencyNode(
            key=key,
            kind=kind,
            resourceId=identifier,
            dependencies=dependencies,
            configuration=config,
        ).model_dump()
        return key

    def source_dependencies(self, config):
        source = config['source']
        if config['origin'] == 'etl':
            return [self.visit('etl', source['etlId'])]
        if config['origin'] == 'prediction':
            return [self.visit('inference', source['deploymentId'])]
        self.resource(source['connectorId'], 'connector')
        return []

    def graph(self, kind, identifier):
        root = self.visit(kind, identifier)
        return {'root': root, 'nodes': deepcopy(self.nodes)}


def frozen_resources(graphs):
    return {
        node['resourceId']: node['configuration']
        for graph in graphs
        for node in graph['nodes'].values()
        if node['kind'] != 'inference'
    }


def validate_definition(definition):
    _, incoming, disconnected = graph_order(definition)
    if disconnected:
        raise ValueError('All ETL nodes must reach the output')
    for node in definition['nodes']:
        if not node.get('configured', True):
            raise ValueError('Complete every ETL node before deployment')
        node_inputs(node, incoming[node['id']])
        validate_node(node)
