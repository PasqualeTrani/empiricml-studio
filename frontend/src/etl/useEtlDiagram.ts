import type { EtlAnnotations } from './annotationGeometry';
import { useFlowTranslation } from './useFlowTranslation';
import { isFlowOrigin as flowOrigin } from './flowPositioning';
import { supportsGuidedFlows } from './guidedCompatibility';
import { segmentEdges } from './dataflowReorder';
import { useEtlReorder } from './useEtlReorder';
import { type ReactFlowInstance } from '@xyflow/react';
import { useRef, useState, type DragEvent } from 'react';
import { layoutDataflows } from './dataflowLayout';
import { flowNames } from './guidedDataflows';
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
  pipelines?: import('../pipelines/types').Pipeline[];
  definition: EtlDefinition;
  annotationMode?: boolean;
  annotationTools?: HTMLDivElement | null;
  onLayout?: (definition: EtlDefinition) => void;
  readOnly?: boolean;
  onRemoveNode?: (id: string) => void;
  schemas?: Record<string, EtlNodeSchema>;
  catalog: EtlOperation[];
  datasets: ProjectDataset[];
  selected: string;
  previewNodeId?: string;
  onSelect: (id: string) => void;
  onChange: (definition: EtlDefinition) => void;
  onAnnotationsChange?: (annotations: EtlAnnotations) => void;
  onAddOperation?: (
    operation: string,
    position?: { x: number; y: number },
  ) => void;
  onEditNode?: (id: string) => void;
}

export function useEtlDiagram({
  definition: savedDefinition,
  annotationMode = false,
  readOnly = !supportsGuidedFlows(savedDefinition),
  onRemoveNode,
  schemas = {},
  catalog,
  datasets,
  selected,
  previewNodeId,
  onSelect,
  onChange,
  onAnnotationsChange = (annotations) =>
    onChange({ ...savedDefinition, annotations }),
  onAddOperation,
  onEditNode,
}: EtlDiagramProps) {
  const graphReadOnly = readOnly || annotationMode;
  const containerRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [positions, setPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const definition = readOnly
    ? savedDefinition
    : layoutDataflows(savedDefinition, geometry);
  const names = readOnly ? {} : flowNames(savedDefinition);
  const [flow, setFlow] = useState<ReactFlowInstance | null>(null);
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
  const reorder = useEtlReorder({
    definition,
    savedDefinition,
    readOnly: graphReadOnly,
    onChange,
    setPositions,
  });

  const translation = useFlowTranslation({
    definition,
    savedDefinition,
    readOnly,
    onChange,
    setPositions,
  });
  const isFlowOrigin = (id: string) => flowOrigin(definition, id);
  const graphGesture = useRef(false);
  function startDrag(node: GraphNode) {
    graphGesture.current = true;
    if (isFlowOrigin(node.id)) translation.startDrag(node);
    else reorder.startDrag(node);
  }
  function updateDrag(node: GraphNode) {
    translation.updateDrag(node);
    reorder.updateDrag(node);
  }
  function finishDrag(node: GraphNode) {
    translation.finishDrag(node);
    reorder.finishDrag(node);
    graphGesture.current = false;
  }
  function cancelDrag() {
    translation.cancelDrag();
    reorder.cancelDrag();
  }

  const nodes: GraphNode[] = buildEtlNodes({
    definition,
    catalog,
    geometry,
    selected,
    schemas,
    setHoveredNodeId,
    onFocusNode: (id, keyboard = true) => {
      setFocusedNodeId(keyboard ? id : null);
      if (id) onSelect(id);
    },
    readOnly,
    annotationMode,
    names,
    positions,
    setContextMenu,
    onEditNode,
    onSelect,
    menuPosition,
  });

  const hiddenEdges = readOnly
    ? new Set<string>()
    : segmentEdges(
        definition,
        translation.dragging || reorder.dragging || hoveredNodeId || '',
      );
  const edges: Edge[] = buildEtlEdges({
    definition,
    readOnly,
  }).map((edge) => ({ ...edge, hidden: hiddenEdges.has(edge.id) }));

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
    onAnnotationsChange,
    onAddOperation,
    onEditNode,
    containerRef,
    geometry,
    setGeometry,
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
    moveNode: reorder.moveNode,
    moveFlow: translation.move,
    isFlowOrigin,
    graphGestureActive: () => graphGesture.current,
    dragging: translation.dragging || reorder.dragging,
    startDrag,
    updateDrag,
    finishDrag,
    cancelDrag,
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
