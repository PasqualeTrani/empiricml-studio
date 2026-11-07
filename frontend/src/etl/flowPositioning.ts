import { incomingEdges, isTransform } from './guidedDataflows';
import type { EtlDefinition } from './types';
import type { Point } from '../knowledge/types';

// Guided graphs are trees converging on one terminal per connected component.
export function flowGroups(definition: EtlDefinition) {
  return definition.nodes
    .filter((node) => !definition.edges.some((edge) => edge.source === node.id))
    .map((terminal) => {
      const ids: string[] = [];
      function visit(id: string) {
        const node = definition.nodes.find((item) => item.id === id)!;
        incomingEdges(definition, node).forEach((edge) => visit(edge.source));
        ids.push(id);
      }
      visit(terminal.id);
      return { origin: ids[0], ids };
    });
}

export function flowOrigins(displayed: EtlDefinition) {
  return Object.fromEntries(
    flowGroups(displayed).map(({ origin }) => [
      origin,
      displayed.nodes.find((node) => node.id === origin)!.position,
    ]),
  );
}

export function moveFlow(
  saved: EtlDefinition,
  displayed: EtlDefinition,
  id: string,
  delta: Point,
): EtlDefinition {
  const group = flowGroups(displayed).find((item) => item.ids.includes(id));
  if (!group || (!delta.x && !delta.y)) return saved;
  const origins = flowOrigins(displayed);
  const origin = origins[group.origin];
  return {
    ...saved,
    layout: {
      flowOrigins: {
        ...origins,
        [group.origin]: { x: origin.x + delta.x, y: origin.y + delta.y },
      },
    },
  };
}

export function preserveFlowOrigins(
  previous: EtlDefinition,
  next: EtlDefinition,
): EtlDefinition {
  const structure = (definition: EtlDefinition) =>
    JSON.stringify([definition.nodes.map((node) => node.id), definition.edges]);
  if (!next.layout && structure(previous) === structure(next)) return next;
  const origins = Object.fromEntries(
    flowGroups(next).flatMap(({ origin }) => {
      // A split branch retains the former position of its own first Extract.
      const position = previous.nodes.find(
        (node) => node.id === origin,
      )?.position;
      const point = next.layout?.flowOrigins[origin] || position;
      return point ? [[origin, point]] : [];
    }),
  );
  return { ...next, layout: { flowOrigins: origins } };
}

export function isFlowOrigin(definition: EtlDefinition, id: string) {
  const node = definition.nodes.find((item) => item.id === id);
  return !!node && !isTransform(node, definition);
}

export function applyFlowOrigins(automatic: EtlDefinition): EtlDefinition {
  const offsets = new Map<string, Point>();
  for (const group of flowGroups(automatic)) {
    const origin = automatic.layout?.flowOrigins[group.origin];
    if (!origin) continue;
    const initial = automatic.nodes.find(
      (node) => node.id === group.origin,
    )!.position;
    for (const id of group.ids)
      offsets.set(id, { x: origin.x - initial.x, y: origin.y - initial.y });
  }
  return {
    ...automatic,
    nodes: automatic.nodes.map((node) => {
      const offset = offsets.get(node.id);
      return offset
        ? {
            ...node,
            position: {
              x: node.position.x + offset.x,
              y: node.position.y + offset.y,
            },
          }
        : node;
    }),
  };
}
