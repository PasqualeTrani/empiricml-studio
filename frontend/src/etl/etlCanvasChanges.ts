import type { ReactFlowProps, Node } from '@xyflow/react';
import { updateSelection } from '../knowledge/diagramFlow';
import { changeEtlNodes } from './etlFlowChanges';
import type { GraphNode } from './EtlGraphNode';
import type { useEtlDiagram } from './useEtlDiagram';
import type { useEtlAnnotations } from './useEtlAnnotations';
type CanvasContext = {
  state: ReturnType<typeof useEtlDiagram>;
  annotations: ReturnType<typeof useEtlAnnotations>;
  annotationMode: boolean;
};

function onNodesChange(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodesChange']> {
  const { state, annotations } = context;
  const { nodes } = state;
  return (changes) => {
    const graphIds = new Set(nodes.map((node) => node.id));
    changeEtlNodes(
      changes.filter(
        (change) => 'id' in change && graphIds.has(change.id),
      ) as import('@xyflow/react').NodeChange<GraphNode>[],
      state,
    );
    annotations.changeNodes(
      changes.filter(
        (change) =>
          'id' in change &&
          !graphIds.has(change.id) &&
          (!state.graphGestureActive() || change.type === 'dimensions'),
      ),
    );
  };
}

function onEdgesChange(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onEdgesChange']> {
  const { annotations } = context;
  return (changes) => {
    if (annotations.interactive)
      annotations.setSelected((current) => updateSelection(current, changes));
  };
}

function onNodeDragStart(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeDragStart']> {
  const { state, annotations } = context;
  return (_, node) => {
    if (node.type === 'etl') state.startDrag(node as GraphNode);
    else annotations.history.begin();
  };
}

function onNodeDrag(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeDrag']> {
  const { state } = context;
  return (_, node) => {
    if (node.type === 'etl') state.updateDrag(node as GraphNode);
  };
}

function onNodeDragStop(
  context: CanvasContext,
): NonNullable<ReactFlowProps<Node>['onNodeDragStop']> {
  const { state, annotations } = context;
  return (_, node) => {
    if (node.type === 'etl') state.finishDrag(node as GraphNode);
    else annotations.history.end();
  };
}

export function etlCanvasChanges(context: CanvasContext) {
  return {
    onNodesChange: onNodesChange(context),
    onEdgesChange: onEdgesChange(context),
    onNodeDragStart: onNodeDragStart(context),
    onNodeDrag: onNodeDrag(context),
    onNodeDragStop: onNodeDragStop(context),
  };
}
