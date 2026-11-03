import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { CatalogKind, PipelineEditor } from './CanvasCatalog';
import type { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import {
  transformerData,
  featureData,
  algorithmData,
  targetData,
} from './experimentFlowData';

export type CanvasController = ReturnType<typeof useExperimentCanvas>;
export type ComponentData = {
  kind: CatalogKind;
  componentId: string;
  name: string;
  index: number;
  detail?: string;
  error?: string;
  edit: () => void;
};
export type ExperimentFlowNode = Node<ComponentData, 'component'>;
export const NODE_WIDTH = 250;
export const ROW_HEIGHT = 110;

export function experimentFlow(
  editor: PipelineEditor,
  canvas: CanvasController,
) {
  const { config } = editor;
  const nodes: ExperimentFlowNode[] = [];
  const targetY = Math.max(1, config.algorithms.length) * ROW_HEIGHT + 160;
  const groups: Record<CatalogKind, { x: number; y: number }> = {
    transformer: { x: 0, y: 0 },
    feature: { x: 350, y: 0 },
    model: { x: 700, y: 0 },
    target: { x: 700, y: targetY },
  };
  const nextY = {
    transformer: 0,
    feature: 0,
    model: 0,
    target: targetY,
  };
  const add = (data: ComponentData) => {
    const origin = groups[data.kind];
    const height = componentHeight(data);
    nodes.push({
      id: `${data.kind}:${data.componentId}`,
      type: 'component',
      position: { x: origin.x, y: nextY[data.kind] },
      initialWidth: NODE_WIDTH,
      initialHeight: height,
      style: { width: NODE_WIDTH, minHeight: height, pointerEvents: 'all' },
      draggable: data.kind !== 'target',
      selectable: false,
      focusable: false,
      data,
    });
    nextY[data.kind] += height + 20;
  };
  for (const build of [transformerData, featureData, algorithmData, targetData])
    build(editor, canvas, add);
  return { nodes, edges: experimentEdges(nodes) };
}

function experimentEdges(nodes: ExperimentFlowNode[]) {
  const edges: Edge[] = [];
  const items = (kind: CatalogKind) =>
    nodes.filter((n) => n.data.kind === kind);
  const connect = (source: ExperimentFlowNode, target: ExperimentFlowNode) =>
    edges.push({
      id: `${source.id}->${target.id}`,
      source: source.id,
      target: target.id,
      type: 'smoothstep',
      sourceHandle:
        target.data.kind === 'transformer' ? 'sequence-out' : undefined,
      targetHandle:
        target.data.kind === 'transformer' ? 'sequence-in' : undefined,
      markerEnd: { type: MarkerType.ArrowClosed },
      selectable: false,
    });
  const steps = items('transformer'),
    features = items('feature'),
    models = items('model');
  steps.slice(1).forEach((step, index) => connect(steps[index], step));
  features.forEach((feature) => {
    if (steps.length) connect(steps[steps.length - 1], feature);
  });
  models.forEach((model) => {
    features.forEach((feature) => connect(feature, model));
    items('target').forEach((target) => connect(target, model));
  });
  return edges;
}

export function reorderDestination(
  nodes: ExperimentFlowNode[],
  source: ExperimentFlowNode,
  point: { x: number; y: number },
) {
  const group = nodes.filter((node) => node.data.kind === source.data.kind);
  const first = group[0],
    last = group.at(-1);
  if (!first || !last) return null;
  if (
    point.x < first.position.x ||
    point.x > first.position.x + NODE_WIDTH ||
    point.y < first.position.y - 20 ||
    point.y > last.position.y + (last.initialHeight || ROW_HEIGHT)
  )
    return null;
  return group.reduce(
    (closest, node, index) =>
      Math.abs(point.y - node.position.y - (node.initialHeight || 80) / 2) <
      Math.abs(
        point.y -
          group[closest].position.y -
          (group[closest].initialHeight || 80) / 2,
      )
        ? index
        : closest,
    0,
  );
}

function componentHeight(data: ComponentData) {
  if (data.kind === 'feature')
    return Math.max(80, Math.ceil(data.name.length / 27) * 20 + 24);
  return Math.max(90, 80 + Math.ceil((data.error?.length || 0) / 30) * 18);
}
