import type { EtlDefinition, EtlEdge, EtlNode } from './types';

export function nodeDisplayName(
  node: EtlNode | undefined,
  fallback = 'Nodo',
): string {
  return node?.label?.trim() || node?.operation || fallback;
}

export function nextNodeLabel(
  nodes: EtlNode[],
  entry: { operation: string; label: string },
): string {
  const base = entry.label.trim() || entry.operation;
  const used = new Set(nodes.map((node) => node.label.trim()));
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base} ${index}`)) index += 1;
  return `${base} ${index}`;
}

export function formatEtlError(message: string, nodes: EtlNode[]): string {
  if (!message) return '';
  let formatted = message;
  for (const node of nodes) {
    if (!node.id) continue;
    const name = nodeDisplayName(node);
    formatted = formatted
      .split(`Node ${node.id}`)
      .join(`Nodo "${name}"`)
      .split(node.id)
      .join(`"${name}"`);
  }
  return formatted;
}

export function hasRequiredInputs(node: EtlNode, edges: EtlEdge[]) {
  const incoming = edges.filter((edge) => edge.target === node.id);
  if (node.operation === 'extract') return true;
  if (node.operation === 'join')
    return (
      incoming.length === 2 &&
      ['left', 'right'].every((port) =>
        incoming.some((edge) => edge.port === port),
      )
    );
  if (node.operation === 'custom_function') return incoming.length >= 1;
  if (node.operation === 'union') return incoming.length >= 2;
  return incoming.length === 1;
}

export function allNodesReachOutput(definition: EtlDefinition) {
  const reachable = new Set<string>();
  function visit(id: string) {
    if (reachable.has(id)) return;
    reachable.add(id);
    definition.edges
      .filter((edge) => edge.target === id)
      .forEach((edge) => visit(edge.source));
  }
  if (definition.output) visit(definition.output);
  return (
    definition.nodes.length > 0 &&
    definition.nodes.every((node) => reachable.has(node.id))
  );
}
