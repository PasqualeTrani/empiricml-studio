import type { EtlDefinition, EtlEdge, EtlNode } from './types';

export type PerimeterHandle =
  | 'top'
  | 'top-right'
  | 'right'
  | 'bottom-right'
  | 'bottom'
  | 'bottom-left'
  | 'left'
  | 'top-left';

export const PERIMETER_HANDLES: PerimeterHandle[] = [
  'top',
  'top-right',
  'right',
  'bottom-right',
  'bottom',
  'bottom-left',
  'left',
  'top-left',
];

const OCTANT_PAIRS: Array<{
  sourceHandle: PerimeterHandle;
  targetHandle: PerimeterHandle;
}> = [
  { sourceHandle: 'right', targetHandle: 'left' },
  { sourceHandle: 'bottom-right', targetHandle: 'top-left' },
  { sourceHandle: 'bottom', targetHandle: 'top' },
  { sourceHandle: 'bottom-left', targetHandle: 'top-right' },
  { sourceHandle: 'left', targetHandle: 'right' },
  { sourceHandle: 'top-left', targetHandle: 'bottom-right' },
  { sourceHandle: 'top', targetHandle: 'bottom' },
  { sourceHandle: 'top-right', targetHandle: 'bottom-left' },
];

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

export function resolveOutputNode(
  nodes: EtlNode[],
  edges: EtlEdge[],
  currentOutput?: string | null,
): string | null {
  if (!nodes.length) return null;
  const validIds = new Set(nodes.map((node) => node.id));
  const validEdges = edges.filter(
    (edge) => validIds.has(edge.source) && validIds.has(edge.target),
  );
  const sources = new Set(validEdges.map((edge) => edge.source));
  const targets = new Set(validEdges.map((edge) => edge.target));
  const sinks = nodes.filter((node) => !sources.has(node.id));
  if (!sinks.length) {
    return currentOutput && validIds.has(currentOutput)
      ? currentOutput
      : nodes[nodes.length - 1].id;
  }
  const connectedSinks = sinks.filter((node) => targets.has(node.id));
  if (connectedSinks.length) {
    if (
      currentOutput &&
      connectedSinks.some((node) => node.id === currentOutput)
    )
      return currentOutput;
    return connectedSinks[connectedSinks.length - 1].id;
  }
  const transformSinks = sinks.filter((node) => node.operation !== 'extract');
  const pool = transformSinks.length ? transformSinks : sinks;
  return pool[pool.length - 1].id;
}

export function withResolvedOutput(definition: EtlDefinition): EtlDefinition {
  const output = resolveOutputNode(
    definition.nodes,
    definition.edges,
    definition.output,
  );
  return output === definition.output ? definition : { ...definition, output };
}

function chooseJoinPort(
  incoming: EtlEdge[],
  preferred?: 'input' | 'left' | 'right',
): 'left' | 'right' {
  if (preferred === 'left' || preferred === 'right') return preferred;
  return incoming.some((edge) => edge.port === 'left') ? 'right' : 'left';
}

export function connectNodes(
  definition: EtlDefinition,
  sourceId: string,
  targetId: string,
  preferredPort?: 'input' | 'left' | 'right',
): EtlDefinition {
  const target = definition.nodes.find((item) => item.id === targetId);
  const source = definition.nodes.find((item) => item.id === sourceId);
  if (
    !source ||
    !target ||
    sourceId === targetId ||
    target.operation === 'extract'
  ) {
    return definition;
  }
  const incoming = definition.edges.filter((edge) => edge.target === targetId);
  const port: 'input' | 'left' | 'right' =
    target.operation === 'join'
      ? chooseJoinPort(incoming, preferredPort)
      : 'input';
  if (
    target.operation === 'union' &&
    incoming.some((edge) => edge.source === sourceId)
  ) {
    return definition;
  }
  const retained = definition.edges.filter((edge) => {
    if (edge.target !== targetId) return true;
    if (target.operation === 'union') return true;
    if (target.operation === 'join') return edge.port !== port;
    return false;
  });
  const edges: EtlEdge[] = [
    ...retained,
    { id: crypto.randomUUID(), source: sourceId, target: targetId, port },
  ];
  return {
    ...definition,
    edges,
    output: resolveOutputNode(definition.nodes, edges, definition.output),
  };
}

export function swapJoinInputs(
  definition: EtlDefinition,
  joinNodeId: string,
): EtlDefinition {
  const edges: EtlEdge[] = definition.edges.map((edge) => {
    if (edge.target !== joinNodeId) return edge;
    if (edge.port === 'left') return { ...edge, port: 'right' };
    if (edge.port === 'right') return { ...edge, port: 'left' };
    return edge;
  });
  return { ...definition, edges };
}

export function isPerimeterHandle(
  value: string | null | undefined,
): value is PerimeterHandle {
  return !!value && (PERIMETER_HANDLES as string[]).includes(value);
}

export function resolveEdgeHandles(
  sourceNode: EtlNode | undefined,
  targetNode: EtlNode | undefined,
  remembered?: {
    sourceHandle?: string | null;
    targetHandle?: string | null;
  },
): { sourceHandle: PerimeterHandle; targetHandle: PerimeterHandle } {
  const dx = (targetNode?.position.x ?? 260) - (sourceNode?.position.x ?? 0);
  const dy = (targetNode?.position.y ?? 0) - (sourceNode?.position.y ?? 0);
  const angle = Math.atan2(dy, dx);
  const octant = Math.round(angle / (Math.PI / 4));
  const normalized = ((octant % 8) + 8) % 8;
  const fallback = OCTANT_PAIRS[normalized];
  return {
    sourceHandle: isPerimeterHandle(remembered?.sourceHandle)
      ? remembered.sourceHandle
      : fallback.sourceHandle,
    targetHandle: isPerimeterHandle(remembered?.targetHandle)
      ? remembered.targetHandle
      : fallback.targetHandle,
  };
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
