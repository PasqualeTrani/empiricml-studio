import type { EtlDefinition, EtlEdge, EtlNode } from './types';
import { nodeDisplayName } from './etlGraphHelpers';

export const isMerge = (node: EtlNode, definition?: EtlDefinition) =>
  node.operation === 'join' ||
  node.operation === 'union' ||
  (node.operation === 'custom_function' &&
    (definition
      ? definition.edges.filter((edge) => edge.target === node.id).length
      : (node.parameters.inputs as unknown[] | undefined)?.length || 0) >= 2);
export const isTransform = (node: EtlNode, definition?: EtlDefinition) =>
  node.operation !== 'extract' && !isMerge(node, definition);

export function incomingEdges(definition: EtlDefinition, node: EtlNode) {
  const edges = definition.edges.filter((edge) => edge.target === node.id);
  if (node.operation === 'custom_function') {
    const inputs = node.parameters.inputs as { edgeId: string }[] | undefined;
    return [...edges].sort(
      (a, b) =>
        (inputs?.findIndex((item) => item.edgeId === a.id) ?? 0) -
        (inputs?.findIndex((item) => item.edgeId === b.id) ?? 0),
    );
  }
  return node.operation === 'join'
    ? [...edges].sort(
        (a, b) => Number(a.port === 'right') - Number(b.port === 'right'),
      )
    : edges;
}

export function flowNames(definition: EtlDefinition) {
  const names: Record<string, string> = {};
  function visit(node: EtlNode): string {
    if (names[node.id]) return names[node.id];
    const inputs = incomingEdges(definition, node);
    return (names[node.id] =
      node.operation === 'extract'
        ? nodeDisplayName(node)
        : inputs
            .map((edge) =>
              visit(definition.nodes.find((item) => item.id === edge.source)!),
            )
            .join(' - '));
  }
  definition.nodes.forEach(visit);
  return names;
}

export function availableFlows(definition: EtlDefinition) {
  const names = flowNames(definition);
  const terminals = definition.nodes.filter(
    (node) => !definition.edges.some((edge) => edge.source === node.id),
  );
  return terminals.map((node, index) => ({
    id: node.id,
    name:
      terminals.filter((item) => names[item.id] === names[node.id]).length > 1
        ? `${names[node.id]} (${index + 1})`
        : names[node.id],
  }));
}

export function withGuidedOutput(definition: EtlDefinition): EtlDefinition {
  const terminals = definition.nodes.filter(
    (node) => !definition.edges.some((edge) => edge.source === node.id),
  );
  return {
    ...definition,
    output: terminals.length === 1 ? terminals[0].id : null,
  };
}

export function proposedEdges(node: EtlNode, inputs: string[]): EtlEdge[] {
  return inputs.map((source, index) => ({
    id: crypto.randomUUID(),
    source,
    target: node.id,
    port:
      node.operation === 'join' ? (index === 0 ? 'left' : 'right') : 'input',
  }));
}

export function dependentNodes(
  definition: EtlDefinition,
  id: string,
): string[] {
  const ids = new Set([id]);
  function visit(source: string) {
    definition.edges
      .filter((edge) => edge.source === source)
      .forEach((edge) => {
        if (!ids.has(edge.target)) {
          ids.add(edge.target);
          visit(edge.target);
        }
      });
  }
  visit(id);
  return definition.nodes
    .filter((node) => ids.has(node.id))
    .map((node) => node.id);
}

export function deleteFlowNode(definition: EtlDefinition, id: string) {
  const node = definition.nodes.find((item) => item.id === id);
  if (!node) return definition;
  const removed = new Set(
    isTransform(node, definition) ? [id] : dependentNodes(definition, id),
  );
  const predecessor = definition.edges.find(
    (edge) => edge.target === id,
  )?.source;
  const edges = definition.edges.flatMap((edge) => {
    if (isTransform(node, definition) && edge.source === id && predecessor)
      return [{ ...edge, source: predecessor }];
    return removed.has(edge.source) || removed.has(edge.target) ? [] : [edge];
  });
  return withGuidedOutput({
    ...definition,
    nodes: definition.nodes.filter((item) => !removed.has(item.id)),
    edges,
  });
}

// A segment stops at a source or merge in either direction.
export function transformSegment(
  definition: EtlDefinition,
  id: string,
): string[] {
  const node = definition.nodes.find((item) => item.id === id);
  if (!node || !isTransform(node, definition)) return [];
  let first = node;
  for (;;) {
    const previousId = definition.edges.find(
      (edge) => edge.target === first.id,
    )?.source;
    const previous = definition.nodes.find((item) => item.id === previousId);
    if (!previous || !isTransform(previous, definition)) break;
    first = previous;
  }
  const segment = [first.id];
  for (;;) {
    const nextId = definition.edges.find(
      (edge) => edge.source === segment.at(-1),
    )?.target;
    const next = definition.nodes.find((item) => item.id === nextId);
    if (!next || !isTransform(next, definition)) break;
    segment.push(next.id);
  }
  return segment;
}

export function reorderTransform(
  definition: EtlDefinition,
  id: string,
  target: string,
) {
  const segment = transformSegment(definition, id);
  if (id === target || !segment.includes(target)) return definition;
  const ordered = [...segment];
  ordered.splice(ordered.indexOf(id), 1);
  ordered.splice(segment.indexOf(target), 0, id);
  const predecessor = definition.edges.find(
    (edge) => edge.target === segment[0],
  )!.source;
  const edges = definition.edges.map((edge) => {
    const index = ordered.indexOf(edge.target);
    if (index >= 0)
      return {
        ...edge,
        source: index === 0 ? predecessor : ordered[index - 1],
      };
    if (edge.source === segment.at(-1))
      return { ...edge, source: ordered.at(-1)! };
    return edge;
  });
  return withGuidedOutput({ ...definition, edges });
}
