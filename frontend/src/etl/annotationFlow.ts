import { flowNodes } from '../knowledge/diagramFlow';
import type { Definition } from '../knowledge/types';
import type { Node } from '@xyflow/react';
import type { ConnectionFlowEdge } from '../knowledge/ConnectionEdge';
export function annotationFlow({
  drawing,
  projected,
  selected,
  measured,
  interactive,
}: {
  drawing: Definition;
  projected: Definition;
  selected: Set<string>;
  measured: Node[];
  interactive: boolean;
}) {
  const nodes = flowNodes({ ...drawing, connections: [] }, selected, measured)
    .concat(
      flowNodes(
        { ...projected, shapes: projected.shapes },
        selected,
        measured,
      ).filter((node) => node.type === 'anchor'),
    )
    .map((node) => ({
      ...node,
      draggable: interactive && node.type !== 'anchor',
      selectable: interactive && node.type !== 'anchor',
      focusable: interactive && node.type !== 'anchor',
      style: {
        ...node.style,
        pointerEvents: interactive ? undefined : ('none' as const),
      },
    }));
  const edges: ConnectionFlowEdge[] = projected.connections.map((edge) => ({
    id: edge.id,
    type: 'connection',
    source: `anchor:${edge.id}:start`,
    target: `anchor:${edge.id}:end`,
    data: { connection: edge },
    selected: interactive && selected.has(edge.id),
    selectable: interactive,
    focusable: interactive,
    style: { pointerEvents: interactive ? undefined : 'none' },
  }));

  return { nodes, edges };
}
