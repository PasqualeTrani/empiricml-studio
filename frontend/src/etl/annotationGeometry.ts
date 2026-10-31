import { endpointPosition, portPosition } from '../knowledge/geometry';
import type {
  Connection,
  Definition,
  Endpoint,
  Point,
  Port,
  Shape,
} from '../knowledge/types';
import type { EtlDefinition } from './types';

export type AnnotationShape = Shape & {
  association?: { nodeId: string; offset: Point } | null;
};
export type AnnotationEndpoint =
  | Point
  | { kind: 'node' | 'shape'; id: string; port: Port };
export type AnnotationConnection = Omit<Connection, 'start' | 'end'> & {
  start: AnnotationEndpoint;
  end: AnnotationEndpoint;
};
export type EtlAnnotations = {
  shapes: AnnotationShape[];
  connections: AnnotationConnection[];
};
export const EMPTY_ANNOTATIONS: EtlAnnotations = {
  shapes: [],
  connections: [],
};
export type NodeAnchors = Record<string, Shape>;

// References exist only in the adapter's geometry, never as visible shape nodes.
export function nodeAnchors(
  definition: EtlDefinition,
  positions: Record<string, Point> = {},
): NodeAnchors {
  return Object.fromEntries(
    definition.nodes.map((node) => {
      const point = positions[node.id] || node.position;
      return [
        node.id,
        {
          id: `etl-reference:${node.id}`,
          kind: 'rectangle',
          x: point.x + 38,
          y: point.y + 10,
          width: 64,
          height: 64,
          text: node.label || node.operation,
          color: '#EBD4CB',
          orientation: 0,
        },
      ];
    }),
  );
}
export function center(anchor: Shape): Point {
  return { x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2 };
}
export function projectAnnotations(
  annotations: EtlAnnotations,
  anchors: NodeAnchors,
): Definition {
  const shapes = annotations.shapes.map((shape) => {
    const anchor = shape.association && anchors[shape.association.nodeId];
    if (!anchor || !shape.association) return shape;
    const origin = center(anchor);
    return {
      ...shape,
      x: origin.x + shape.association.offset.x,
      y: origin.y + shape.association.offset.y,
    };
  });
  const references = Object.values(anchors);
  const allShapes = [...shapes, ...references];
  const endpoint = (value: AnnotationEndpoint): Endpoint =>
    'x' in value
      ? value
      : {
          shapeId: value.kind === 'node' ? anchors[value.id].id : value.id,
          port: value.port,
        };
  return {
    version: 1,
    shapes: allShapes,
    connections: annotations.connections.map((connection) => {
      const start = endpoint(connection.start),
        end = endpoint(connection.end);
      const midpoint = connectionMidpoint(start, end, allShapes);
      return {
        ...connection,
        start,
        end,
        control: {
          x: midpoint.x + connection.control.x,
          y: midpoint.y + connection.control.y,
        },
      };
    }),
  };
}
export function connectionMidpoint(
  start: Endpoint,
  end: Endpoint,
  shapes: Shape[],
): Point {
  const a = endpointPosition(start, shapes),
    b = endpointPosition(end, shapes);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
export function storeEndpoint(
  endpoint: Endpoint,
  anchors: NodeAnchors,
): AnnotationEndpoint {
  if ('x' in endpoint) return endpoint;
  const node = Object.entries(anchors).find(
    ([, shape]) => shape.id === endpoint.shapeId,
  );
  return {
    kind: node ? 'node' : 'shape',
    id: node ? node[0] : endpoint.shapeId,
    port: endpoint.port,
  };
}

// Also applied on undo: deleted graph nodes must never be resurrected by history.
export function detachMissingNodes(
  annotations: EtlAnnotations,
  anchors: NodeAnchors,
  previous: NodeAnchors,
): EtlAnnotations {
  const old = projectAnnotations(annotations, { ...previous, ...anchors });
  const shapes = annotations.shapes.map((shape) =>
    shape.association && !anchors[shape.association.nodeId]
      ? {
          ...old.shapes.find((item) => item.id === shape.id)!,
          association: null,
        }
      : shape,
  );
  const detach = (endpoint: AnnotationEndpoint): AnnotationEndpoint => {
    if ('x' in endpoint || endpoint.kind !== 'node' || anchors[endpoint.id])
      return endpoint;
    return previous[endpoint.id]
      ? portPosition(previous[endpoint.id], endpoint.port)
      : { x: 0, y: 0 };
  };
  return {
    shapes,
    connections: annotations.connections.map((edge) => ({
      ...edge,
      start: detach(edge.start),
      end: detach(edge.end),
    })),
  };
}
