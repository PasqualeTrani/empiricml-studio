"""Validate dependency graphs and compile only the requested node's ancestry."""

from collections import Counter

import polars as pl
from studio.dataset_paths import dataset_path
from studio.etl_transforms import transform


def graph_order(definition, target=None):
    nodes = {node['id']: node for node in definition['nodes']}
    incoming = {identifier: [] for identifier in nodes}
    for edge in definition['edges']:
        if edge['source'] not in nodes or edge['target'] not in nodes:
            raise ValueError('edges: link references a missing node')
        incoming[edge['target']].append(edge)
    target = target or definition['output']
    if target not in nodes:
        raise ValueError('output: select an existing output node')
    order, visiting, visited = [], set(), set()

    def visit(identifier):
        if identifier in visiting:
            raise ValueError(f'Node {identifier}: edges contain a cycle')
        if identifier in visited:
            return
        visiting.add(identifier)
        for edge in incoming[identifier]:
            visit(edge['source'])
        visiting.remove(identifier)
        visited.add(identifier)
        order.append(identifier)

    visit(target)
    reachable = set(order)
    # Even previews must reject a cycle elsewhere, without requiring draft parameters.
    for identifier in nodes:
        visit(identifier)
    return (
        [identifier for identifier in order if identifier in reachable],
        incoming,
        sorted(set(nodes) - reachable),
    )


def node_inputs(node, edges):
    operation = node['operation']
    if operation == 'extract':
        if edges:
            raise ValueError('inputs: Extract cannot have inputs')
        return []
    if operation == 'join':
        if sorted(edge['port'] for edge in edges) != ['left', 'right']:
            raise ValueError('inputs: connect one left and one right input')
        return [
            next(edge['source'] for edge in edges if edge['port'] == port)
            for port in ['left', 'right']
        ]
    if operation == 'custom_function':
        from studio.custom_code import validate_bindings

        bindings = validate_bindings(node['parameters'].get('inputs'))
        if (
            {item['edgeId'] for item in bindings} != {edge['id'] for edge in edges}
            or len(bindings) != len(edges)
            or len({edge['source'] for edge in edges}) != len(edges)
            or any(edge['port'] != 'input' for edge in edges)
        ):
            raise ValueError(
                'inputs: custom function bindings must match distinct incoming edges'
            )
        sources = {edge['id']: edge['source'] for edge in edges}
        return [sources[item['edgeId']] for item in bindings]
    if operation == 'union':
        if len(edges) < 2 or any(edge['port'] != 'input' for edge in edges):
            raise ValueError('inputs: union requires at least two inputs')
    elif len(edges) != 1 or edges[0]['port'] != 'input':
        raise ValueError('inputs: connect one input')
    return [edge['source'] for edge in edges]


def compile_graph(definition, datasets, target=None, models=None):
    order, incoming, disconnected = graph_order(definition, target)
    if target is None and disconnected:
        raise ValueError(f'edges: disconnected nodes: {", ".join(disconnected)}')
    nodes = {node['id']: node for node in definition['nodes']}
    consumers = Counter(edge['source'] for edge in definition['edges'])
    results = {}
    for identifier in order:
        node = nodes[identifier]
        try:
            inputs = node_inputs(node, incoming[identifier])
            if node['operation'] == 'extract':
                record = (
                    datasets.get(identifier)
                    or datasets[node['parameters']['datasetId']]
                )
                frame = pl.scan_parquet(dataset_path(record))
            elif node['operation'] == 'pipeline':
                from studio.pipelines.inference import infer

                frame = infer(
                    results[inputs[0]],
                    node['parameters'],
                    (models or {}).get(identifier),
                )
            else:
                frame = transform(
                    node['operation'],
                    [results[key] for key in inputs],
                    node['parameters'],
                )
            frame.collect_schema()
            results[identifier] = frame.cache() if consumers[identifier] > 1 else frame
        except Exception as error:
            raise ValueError(
                f'Node {identifier} ({node["operation"]}): {error}'
            ) from None
    return results[target or definition['output']], disconnected
