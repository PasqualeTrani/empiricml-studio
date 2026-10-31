import { supportsGuidedFlows } from './guidedCompatibility';
import { dragTarget } from './dataflowReorder';
import { type ReactFlowInstance } from '@xyflow/react';
import { useRef, useState, type DragEvent } from 'react';
import { layoutDataflows } from './dataflowLayout';
import {
  flowNames,
  reorderTransform,
  transformSegment,
} from './guidedDataflows';
import type {
  EtlDefinition,
  EtlNodeSchema,
  EtlOperation,
  ProjectDataset,
} from './types';

import type { Edge } from '@xyflow/react';
import { dropEtlOperation } from './etlFlowChanges';
import { buildEtlEdges, buildEtlNodes } from './etlFlowNodes';
import type { GraphNode } from './EtlGraphNode';
export interface EtlDiagramProps {
  definition: EtlDefinition;
  vertical?: boolean;
  readOnly?: boolean;
  onRemoveNode?: (id: string) => void;
  schemas?: Record<string, EtlNodeSchema>;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  selected: string;
  previewNodeId?: string;
  onSelect: (id: string) => void;
  onChange: (definition: EtlDefinition) => void;
  onAddOperation?: (
    operation: string,
    position?: { x: number; y: number },
  ) => void;
  onEditNode?: (id: string) => void;
}

export function useEtlDiagram({
  definition: savedDefinition,
  vertical = false,
  readOnly = !supportsGuidedFlows(savedDefinition),
  onRemoveNode,
  schemas = {},
  catalog,
  datasets,
  selected,
  previewNodeId,
  onSelect,
  onChange,
  onAddOperation,
  onEditNode,
}: EtlDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [positions, setPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const definition = readOnly
    ? savedDefinition
    : layoutDataflows(savedDefinition, vertical, geometry);
  const names = readOnly ? {} : flowNames(savedDefinition);
  const [flow, setFlow] = useState<ReactFlowInstance<GraphNode> | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    kind: 'node';
    id: string;
    x: number;
    y: number;
  } | null>(null);

  function menuPosition(event: { clientX: number; clientY: number }) {
    return contextMenuPosition(
      event,
      containerRef.current?.getBoundingClientRect(),
    );
  }

  function removeNode(id: string) {
    if (!readOnly) onRemoveNode?.(id);
    setHoveredNodeId(null);
    setFocusedNodeId(null);
  }
  function moveNode(id: string, direction: number) {
    if (readOnly) return;
    const segment = transformSegment(savedDefinition, id);
    const target = segment[segment.indexOf(id) + direction];
    if (target) onChange(reorderTransform(savedDefinition, id, target));
  }
  function finishDrag(node: GraphNode) {
    setPositions({});
    if (readOnly) return;
    const target = dragTarget(definition, node, vertical);
    if (target) onChange(reorderTransform(savedDefinition, node.id, target.id));
  }

  const nodes: GraphNode[] = buildEtlNodes({
    definition,
    catalog,
    geometry,
    selected,
    schemas,
    setHoveredNodeId,
    onFocusNode: (id) => {
      setFocusedNodeId(id);
      if (id) onSelect(id);
    },
    readOnly,
    names,
    positions,
    setContextMenu,
    onEditNode,
    onSelect,
    menuPosition,
  });

  const edges: Edge[] = buildEtlEdges({
    definition,
    vertical,
    readOnly,
  });

  const handleDrop = (event: DragEvent<HTMLDivElement>): void =>
    dropEtlOperation(event, { flow, onAddOperation });

  return {
    definition,
    savedDefinition,
    schemas,
    catalog,
    datasets,
    selected,
    previewNodeId,
    onSelect,
    onChange,
    onAddOperation,
    onEditNode,
    containerRef,
    geometry,
    setGeometry,
    vertical,
    readOnly,
    flow,
    setFlow,
    hoveredNodeId,
    focusedNodeId,
    setHoveredNodeId,
    setFocusedNodeId,
    contextMenu,
    setContextMenu,
    menuPosition,
    removeNode,
    moveNode,
    finishDrag,
    setPositions,
    positions,
    names,
    nodes,
    edges,
    handleDrop,
  };
}

function contextMenuPosition(
  event: { clientX: number; clientY: number },
  rect?: DOMRect,
) {
  if (!rect) return { x: 16, y: 16 };
  return {
    x: Math.max(
      8,
      Math.min(event.clientX - rect.left, Math.max(8, rect.width - 180)),
    ),
    y: Math.max(
      8,
      Math.min(event.clientY - rect.top, Math.max(8, rect.height - 140)),
    ),
  };
}
