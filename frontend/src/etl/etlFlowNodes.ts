import { MarkerType } from '@xyflow/react';
import { resolveEdgeHandles } from './etlGraphHelpers';

import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';
export function buildEtlNodes({
  definition,
  catalog,
  geometry,
  selected,
  selectedEdge,
  schemas,
  setHoveredNodeId,
  setContextMenu,
  onEditNode,
  setSelectedEdge,
  onSelect,
  menuPosition,
}: Pick<
  ReturnType<typeof useEtlDiagram>,
  | 'definition'
  | 'catalog'
  | 'geometry'
  | 'selected'
  | 'selectedEdge'
  | 'schemas'
  | 'setHoveredNodeId'
  | 'setContextMenu'
  | 'onEditNode'
  | 'setSelectedEdge'
  | 'onSelect'
  | 'menuPosition'
>): GraphNode[] {
  const nodes: GraphNode[] = definition.nodes.map((node) => {
    const entry = catalog.find((item) => item.operation === node.operation);
    return {
      id: node.id,
      type: 'etl',
      measured: geometry[node.id],
      position: node.position,
      selected: selected === node.id && !selectedEdge,
      data: {
        label: node.label || entry?.label || node.operation,
        category: entry?.category || 'source',
        issue:
          node.configured === false
            ? 'Da configurare'
            : schemas[node.id]?.issue
              ? 'Configurazione non valida'
              : undefined,
        onHover: (id) => setHoveredNodeId(id),
        onLeave: (id) =>
          setHoveredNodeId((current) => (current === id ? null : current)),
        onEdit: (id) => {
          setHoveredNodeId(null);
          setContextMenu(null);
          onEditNode?.(id);
        },
        onContext: (event, id) => {
          event.preventDefault();
          event.stopPropagation();
          setHoveredNodeId(null);
          setSelectedEdge('');
          onSelect(id);
          setContextMenu({ kind: 'node', id, ...menuPosition(event) });
        },
      },
    };
  });

  return nodes;
}
export function buildEtlEdges({
  definition,
  edgeHandles,
  selectedEdge,
}: Pick<
  ReturnType<typeof useEtlDiagram>,
  'definition' | 'edgeHandles' | 'selectedEdge'
>) {
  const edges = definition.edges.map((edge) => {
    const sourceNode = definition.nodes.find((item) => item.id === edge.source);
    const targetNode = definition.nodes.find((item) => item.id === edge.target);
    const handles = resolveEdgeHandles(
      sourceNode,
      targetNode,
      edgeHandles[edge.id],
    );
    const label =
      targetNode?.operation === 'join'
        ? edge.port === 'left'
          ? 'Sinistro'
          : 'Destro'
        : undefined;
    return {
      ...edge,
      selected: selectedEdge === edge.id,
      interactionWidth: 24,
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      label,
      markerEnd: { type: MarkerType.ArrowClosed },
    };
  });

  return edges;
}
