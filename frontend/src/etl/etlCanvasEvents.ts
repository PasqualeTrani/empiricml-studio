import type { ReactFlowProps, Node } from '@xyflow/react';
import type { useEtlDiagram } from './useEtlDiagram';
import type { useEtlAnnotations } from './useEtlAnnotations';
type CanvasContext = {
  state: ReturnType<typeof useEtlDiagram>;
  annotations: ReturnType<typeof useEtlAnnotations>;
  annotationMode: boolean;
};

function onPaneClick(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onPaneClick']> {
  const { state, annotations, annotationMode } = context;
  const { setContextMenu, onSelect } = state;
  return () => {
    setContextMenu(null);
    if (!annotationMode || annotations.interactive) {
      onSelect('');
      annotations.setSelected(new Set());
    }
  };
}

function onMoveStart(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onMoveStart']> {
  const { state } = context;
  const { setContextMenu } = state;
  return () => setContextMenu(null);
}

function onNodeClick(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeClick']> {
  const { state, annotations, annotationMode } = context;
  const { setContextMenu, setFocusedNodeId, onSelect } = state;
  return (_, node) => {
    setContextMenu(null);
    setFocusedNodeId(null);
    if (node.type === 'etl' && (!annotationMode || annotations.interactive))
      onSelect(node.id);
  };
}

function onNodeDoubleClick(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeDoubleClick']> {
  const { state, annotationMode } = context;
  const { setHoveredNodeId, setContextMenu, onEditNode } = state;
  return (_, node) => {
    setHoveredNodeId(null);
    setContextMenu(null);
    if (!state.readOnly && !annotationMode && node.type === 'etl')
      onEditNode?.(node.id);
  };
}

function onNodeMouseEnter(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeMouseEnter']> {
  const { state } = context;
  const { setHoveredNodeId } = state;
  return (_, node) => node.type === 'etl' && setHoveredNodeId(node.id);
}

function onNodeMouseLeave(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeMouseLeave']> {
  const { state } = context;
  const { setHoveredNodeId } = state;
  return (_, node) =>
    setHoveredNodeId((current) => (current === node.id ? null : current));
}

function onNodeContextMenu(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeContextMenu']> {
  const { state, annotationMode } = context;
  const { setHoveredNodeId, onSelect, setContextMenu, menuPosition } = state;
  return (event, node) => {
    event.preventDefault();
    event.stopPropagation();
    if (node.type !== 'etl' || annotationMode) return;
    setHoveredNodeId(null);
    onSelect(node.id);
    if (!state.readOnly)
      setContextMenu({
        kind: 'node',
        id: node.id,
        ...menuPosition(event),
      });
  };
}

export function etlCanvasEvents(context: CanvasContext) {
  return {
    onPaneClick: onPaneClick(context),
    onMoveStart: onMoveStart(context),
    onNodeClick: onNodeClick(context),
    onNodeDoubleClick: onNodeDoubleClick(context),
    onNodeMouseEnter: onNodeMouseEnter(context),
    onNodeMouseLeave: onNodeMouseLeave(context),
    onNodeContextMenu: onNodeContextMenu(context),
  };
}
