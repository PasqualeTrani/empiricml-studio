import { type ReactFlowInstance } from '@xyflow/react';
import { useRef, useState, type DragEvent } from 'react';
import { withResolvedOutput } from './etlGraphHelpers';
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
import { useEtlDeleteKeyboard } from './useEtlDeleteKeyboard';
export interface EtlDiagramProps {
  definition: EtlDefinition;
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
  definition,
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
  const [edgeHandles, setEdgeHandles] = useState<
    Record<
      string,
      { sourceHandle?: string | null; targetHandle?: string | null }
    >
  >({});
  const [flow, setFlow] = useState<ReactFlowInstance<GraphNode> | null>(null);
  const [selectedEdge, setSelectedEdge] = useState('');
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    kind: 'node' | 'edge';
    id: string;
    x: number;
    y: number;
  } | null>(null);

  function menuPosition(event: { clientX: number; clientY: number }) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 16, y: 16 };
    return {
      x: Math.max(
        8,
        Math.min(event.clientX - rect.left, Math.max(8, rect.width - 180)),
      ),
      y: Math.max(
        8,
        Math.min(event.clientY - rect.top, Math.max(8, rect.height - 56)),
      ),
    };
  }

  function removeNode(nodeId: string) {
    onChange(
      withResolvedOutput({
        ...definition,
        nodes: definition.nodes.filter((item) => item.id !== nodeId),
        edges: definition.edges.filter(
          (edge) => edge.source !== nodeId && edge.target !== nodeId,
        ),
        output: definition.output === nodeId ? null : definition.output,
      }),
    );
    if (hoveredNodeId === nodeId) setHoveredNodeId(null);
    if (focusedNodeId === nodeId) setFocusedNodeId(null);
  }

  function removeEdge(edgeId: string) {
    onChange(
      withResolvedOutput({
        ...definition,
        edges: definition.edges.filter((edge) => edge.id !== edgeId),
      }),
    );
    if (selectedEdge === edgeId) setSelectedEdge('');
  }

  useEtlDeleteKeyboard({
    selected,
    selectedEdge,
    definition,
    removeNode,
    removeEdge,
    setContextMenu,
  });

  const nodes: GraphNode[] = buildEtlNodes({
    definition,
    catalog,
    geometry,
    selected,
    selectedEdge,
    schemas,
    setHoveredNodeId,
    onFocusNode: setFocusedNodeId,
    setContextMenu,
    onEditNode,
    setSelectedEdge,
    onSelect,
    menuPosition,
  });

  const edges: Edge[] = buildEtlEdges({
    definition,
    edgeHandles,
    selectedEdge,
  });

  const handleDrop = (event: DragEvent<HTMLDivElement>): void =>
    dropEtlOperation(event, { flow, onAddOperation });

  return {
    definition,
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
    edgeHandles,
    setEdgeHandles,
    flow,
    setFlow,
    selectedEdge,
    setSelectedEdge,
    hoveredNodeId,
    focusedNodeId,
    setHoveredNodeId,
    setFocusedNodeId,
    contextMenu,
    setContextMenu,
    menuPosition,
    removeNode,
    removeEdge,
    nodes,
    edges,
    handleDrop,
  };
}
