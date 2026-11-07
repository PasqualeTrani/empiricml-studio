import { MarkerType } from '@xyflow/react';
import { isMerge, isTransform } from './guidedDataflows';

import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';

type DiagramState = ReturnType<typeof useEtlDiagram>;

type NodePresentation = Pick<
  DiagramState,
  | 'definition'
  | 'catalog'
  | 'geometry'
  | 'readOnly'
  | 'names'
  | 'positions'
  | 'selected'
  | 'schemas'
>;
type NodeInteractions = Pick<
  DiagramState,
  | 'setHoveredNodeId'
  | 'setContextMenu'
  | 'onEditNode'
  | 'onSelect'
  | 'menuPosition'
>;
type NodeContext = NodePresentation &
  NodeInteractions & {
    annotationMode: boolean;
    onFocusNode: (id: string | null, keyboard?: boolean) => void;
  };

export function buildEtlNodes(context: NodeContext): GraphNode[] {
  const nodes: GraphNode[] = context.definition.nodes.map((node) => {
    const entry = context.catalog.find(
      (item) => item.operation === node.operation,
    );
    return {
      id: node.id,
      type: 'etl',
      measured: context.geometry[node.id],
      position: context.positions[node.id] || node.position,
      draggable: !context.readOnly,
      selected: context.selected === node.id,
      data: {
        operation: node.operation,
        flowName: !isTransform(node, context.definition)
          ? context.names[node.id]
          : undefined,
        incomplete: node.configured === false,
        label: node.label || entry?.label || node.operation,
        category: entry?.category || 'source',
        issue: nodeIssue(node.configured, context.schemas[node.id]?.issue),
        ...nodeActions(context),
      },
    };
  });

  return nodes;
}
function nodeIssue(configured: boolean | undefined, issue?: string | null) {
  if (configured === false) return 'Da configurare';
  return issue ? 'Configurazione non valida' : undefined;
}

function nodeActions(
  context: NodeContext,
): Pick<
  GraphNode['data'],
  'onFocus' | 'onBlur' | 'onHover' | 'onLeave' | 'onEdit' | 'onContext'
> {
  return {
    onFocus: context.onFocusNode,
    onBlur: () => context.onFocusNode(null),
    onHover: (id) => context.setHoveredNodeId(id),
    onLeave: (id) =>
      context.setHoveredNodeId((current) => (current === id ? null : current)),
    onEdit: (id) => {
      context.setHoveredNodeId(null);
      context.setContextMenu(null);
      if (!context.readOnly && !context.annotationMode)
        context.onEditNode?.(id);
    },
    onContext: (event, id) => {
      event.preventDefault();
      event.stopPropagation();
      context.setHoveredNodeId(null);
      context.onSelect(id);
      if (!context.readOnly && !context.annotationMode)
        context.setContextMenu({
          kind: 'node',
          id,
          ...context.menuPosition(event),
        });
    },
  };
}

export function buildEtlEdges({
  definition,
  readOnly,
}: Pick<DiagramState, 'definition' | 'readOnly'>) {
  return definition.edges.map((edge) => {
    const targetNode = definition.nodes.find((item) => item.id === edge.target);
    const sourceNode = definition.nodes.find((item) => item.id === edge.source);
    const downward = readOnly
      ? Math.abs(
          (targetNode?.position.y || 0) - (sourceNode?.position.y || 0),
        ) >
        Math.abs((targetNode?.position.x || 0) - (sourceNode?.position.x || 0))
      : false;
    return {
      ...edge,
      type: connectionType(definition, targetNode),
      selectable: false,
      focusable: false,
      deletable: false,
      sourceHandle: downward ? 'bottom' : 'right',
      targetHandle: downward ? 'top' : 'left',
      label:
        targetNode?.operation === 'join'
          ? edge.port === 'left'
            ? 'Sinistro'
            : 'Destro'
          : undefined,
      markerEnd: { type: MarkerType.ArrowClosed },
    };
  });
}

function connectionType(
  definition: import('./types').EtlDefinition,
  node?: import('./types').EtlNode,
) {
  return node && isMerge(node, definition) ? 'step' : 'straight';
}
