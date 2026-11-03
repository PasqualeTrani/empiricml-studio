import type { EtlDefinition, EtlNode } from './types';
import { applyFlowOrigins } from './flowPositioning';
import { incomingEdges } from './guidedDataflows';

export function layoutDataflows(
  definition: EtlDefinition,
  geometry: Record<string, { width: number; height: number }> = {},
): EtlDefinition {
  const placements = new Map<string, { depth: number; lanes: number[] }>();
  let nextLane = 0;
  function place(id: string): { depth: number; lanes: number[] } {
    const existing = placements.get(id);
    if (existing) return existing;
    const node = definition.nodes.find((item) => item.id === id)!;
    const inputs = incomingEdges(definition, node).map((edge) =>
      place(edge.source),
    );
    const placement = {
      depth: inputs.length
        ? Math.max(...inputs.map((item) => item.depth)) + 1
        : 0,
      lanes: inputs.length
        ? inputs.flatMap((item) => item.lanes)
        : [nextLane++],
    };
    placements.set(id, placement);
    return placement;
  }
  // Walk each terminal's ordered ancestry to keep merging branches adjacent.
  definition.nodes
    .filter((node) => !definition.edges.some((edge) => edge.source === node.id))
    .sort(
      (a, b) =>
        firstSourceIndex(definition, a) - firstSourceIndex(definition, b),
    )
    .forEach((node) => place(node.id));
  const width = Math.max(
    140,
    ...Object.values(geometry).map((item) => item.width),
  );
  const height = Math.max(
    140,
    ...Object.values(geometry).map((item) => item.height),
  );
  const automatic: EtlDefinition = {
    ...definition,
    nodes: definition.nodes.map((node) => {
      const { depth, lanes } = placements.get(node.id)!;
      const lane = (Math.min(...lanes) + Math.max(...lanes)) / 2;
      return {
        ...node,
        position: { x: depth * (width + 120), y: lane * (height + 100) },
      };
    }),
  };
  return applyFlowOrigins(automatic);
}

function firstSourceIndex(definition: EtlDefinition, node: EtlNode): number {
  if (node.operation === 'extract') return definition.nodes.indexOf(node);
  return Math.min(
    ...incomingEdges(definition, node).map((edge) =>
      firstSourceIndex(
        definition,
        definition.nodes.find((item) => item.id === edge.source)!,
      ),
    ),
  );
}
