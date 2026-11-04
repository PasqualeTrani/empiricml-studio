import {
  MarkerType,
  type Edge,
  type Node,
  type XYPosition,
} from '@xyflow/react';
import type { CatalogKind, PipelineEditor } from './CanvasCatalog';
import type { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import type { ExperimentTooltipData } from './ExperimentTooltip';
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
  tooltip?: ExperimentTooltipData;
  edit: () => void;
};
export type StageEdgeData = {
  sourceX: number;
  targetX: number;
  centerY: number;
};
export type ExperimentFlowNode = Node<ComponentData, 'component'>;
export const NODE_WIDTH = 250;
export const ROW_HEIGHT = 110;
const ROW_GAP = 20;

export const STAGE_ORDER: CatalogKind[] = [
  'transformer',
  'feature',
  'model',
  'target',
];
export const STAGE_X: Record<CatalogKind, number> = {
  transformer: 0,
  feature: 350,
  model: 700,
  target: 1050,
};

export function experimentFlow(
  editor: PipelineEditor,
  canvas: CanvasController,
) {
  const rawItems: ComponentData[] = [];
  const collect = (data: ComponentData) => rawItems.push(data);
  for (const build of [transformerData, featureData, algorithmData, targetData])
    build(editor, canvas, collect);

  const stageHeights = Object.fromEntries(
    STAGE_ORDER.map((kind) => {
      const group = rawItems.filter((item) => item.kind === kind);
      const total = group.reduce(
        (sum, item, idx) =>
          sum + componentHeight(item) + (idx > 0 ? ROW_GAP : 0),
        0,
      );
      return [kind, total];
    }),
  ) as Record<CatalogKind, number>;

  const maxHeight = Math.max(0, ...Object.values(stageHeights));
  const centerY = Math.round(maxHeight / 2);
  const nextY = Object.fromEntries(
    STAGE_ORDER.map((kind) => [
      kind,
      Math.round(centerY - stageHeights[kind] / 2),
    ]),
  ) as Record<CatalogKind, number>;

  const nodes: ExperimentFlowNode[] = rawItems.map((data) => {
    const height = componentHeight(data);
    const y = nextY[data.kind];
    nextY[data.kind] += height + ROW_GAP;
    return {
      id: `${data.kind}:${data.componentId}`,
      type: 'component',
      position: { x: STAGE_X[data.kind], y },
      initialWidth: NODE_WIDTH,
      initialHeight: height,
      style: { width: NODE_WIDTH, minHeight: height, pointerEvents: 'all' },
      draggable: true,
      selectable: false,
      focusable: false,
      data,
    };
  });

  return { nodes, edges: experimentEdges(nodes, centerY) };
}

function experimentEdges(
  nodes: ExperimentFlowNode[],
  centerY: number,
): Edge<StageEdgeData>[] {
  const activeStages = STAGE_ORDER.map((kind) =>
    nodes.filter((node) => node.data.kind === kind),
  ).filter((group) => group.length > 0);

  const edges: Edge<StageEdgeData>[] = [];
  for (let i = 0; i < activeStages.length - 1; i++) {
    const sourceNode = activeStages[i][0];
    const targetNode = activeStages[i + 1][0];
    const fromKind = sourceNode.data.kind;
    const toKind = targetNode.data.kind;
    edges.push({
      id: `stage:${fromKind}->${toKind}`,
      source: sourceNode.id,
      target: targetNode.id,
      type: 'stage',
      data: {
        sourceX: STAGE_X[fromKind] + NODE_WIDTH + 16,
        targetX: STAGE_X[toKind] - 16,
        centerY,
      },
      markerEnd: { type: MarkerType.ArrowClosed },
      selectable: false,
      focusable: false,
    });
  }
  return edges;
}

export function reorderDestination(
  nodes: ExperimentFlowNode[],
  source: ExperimentFlowNode,
  point: XYPosition,
) {
  const group = nodes.filter((node) => node.data.kind === source.data.kind);
  const first = group[0],
    last = group.at(-1);
  if (!first || !last) return null;
  if (
    point.x < first.position.x - 160 ||
    point.x > first.position.x + NODE_WIDTH ||
    point.y < first.position.y - 80 ||
    point.y > last.position.y + (last.initialHeight || ROW_HEIGHT) + 80
  )
    return null;
  return group.reduce(
    (closest, node, index) =>
      Math.abs(point.y - node.position.y) <
      Math.abs(point.y - group[closest].position.y)
        ? index
        : closest,
    0,
  );
}

export function previewExperimentPositions(
  nodes: ExperimentFlowNode[],
  gesture: {
    id: string;
    to: number | null;
    keyboard: boolean;
    point: XYPosition | null;
  } | null,
): Record<string, XYPosition> {
  if (!gesture) return {};
  const source = nodes.find((node) => node.id === gesture.id);
  if (!source) return {};
  const group = nodes.filter((node) => node.data.kind === source.data.kind);
  if (!group.length) return {};
  const ordered = group.filter((node) => node.id !== source.id);
  const targetIndex =
    gesture.to != null
      ? Math.max(0, Math.min(group.length - 1, gesture.to))
      : source.data.index;
  ordered.splice(targetIndex, 0, source);

  const positions: Record<string, XYPosition> = {};
  let y = group[0].position.y;
  const x = group[0].position.x;
  for (const node of ordered) {
    const slot = { x, y };
    y += (node.initialHeight || ROW_HEIGHT) + ROW_GAP;
    positions[node.id] =
      node.id === source.id && gesture.point && !gesture.keyboard
        ? gesture.point
        : slot;
  }
  return positions;
}

function componentHeight(data: ComponentData) {
  if (data.kind === 'feature')
    return Math.max(80, Math.ceil(data.name.length / 27) * 20 + 24);
  return Math.max(90, 80 + Math.ceil((data.error?.length || 0) / 30) * 18);
}
