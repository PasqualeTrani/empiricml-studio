import {
  Background,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  applyNodeChanges,
  useNodesInitialized,
  useReactFlow,
  useStore,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useState, type DragEvent } from 'react';
import { ETL_DRAG_MIME, OperationIcon } from './EtlCatalog';
import {
  PERIMETER_HANDLES,
  connectNodes,
  resolveEdgeHandles,
  withResolvedOutput,
  type PerimeterHandle,
} from './etlGraphHelpers';
import { nodeSummary } from './nodeSummary';
import type {
  Connector,
  EtlDefinition,
  EtlOperation,
  SourceFile,
} from './types';

type GraphNodeData = {
  label: string;
  operation: string;
  operationLabel: string;
  summary: string;
  category: string;
  isOutput: boolean;
  isPreviewed: boolean;
};

type GraphNode = Node<GraphNodeData>;

const HANDLE_POSITIONS: Record<PerimeterHandle, Position> = {
  top: Position.Top,
  'top-right': Position.Top,
  right: Position.Right,
  'bottom-right': Position.Bottom,
  bottom: Position.Bottom,
  'bottom-left': Position.Bottom,
  left: Position.Left,
  'top-left': Position.Top,
};

function DiagramNode({ data }: NodeProps<GraphNode>) {
  return (
    <div className={`etl-diagram-node etl-category-${data.category}`}>
      {PERIMETER_HANDLES.map((handle) => (
        <Handle
          key={handle}
          id={handle}
          type="source"
          position={HANDLE_POSITIONS[handle]}
          className={`etl-handle etl-handle-${handle}`}
        />
      ))}
      <div className="etl-diagram-node-header">
        <strong>
          <OperationIcon
            operation={data.operation}
            category={data.category}
            size={18}
          />{' '}
          <span>{data.label}</span>
        </strong>
        {(data.isOutput || data.isPreviewed) && (
          <div className="etl-node-badges">
            {data.isOutput && (
              <span className="etl-node-badge etl-badge-output">
                Output finale
              </span>
            )}
            {data.isPreviewed && (
              <span className="etl-node-badge etl-badge-preview">
                In anteprima
              </span>
            )}
          </div>
        )}
      </div>
      <small>{data.summary || data.operationLabel}</small>
    </div>
  );
}

const nodeTypes = { etl: DiagramNode };

export function EtlDiagram({
  definition,
  catalog,
  connectors,
  files,
  selected,
  previewNodeId,
  onSelect,
  onChange,
  onAddOperation,
}: {
  definition: EtlDefinition;
  catalog: EtlOperation[];
  connectors: Connector[];
  files: SourceFile[];
  selected: string;
  previewNodeId?: string;
  onSelect: (id: string) => void;
  onChange: (definition: EtlDefinition) => void;
  onAddOperation?: (
    operation: string,
    position?: { x: number; y: number },
  ) => void;
}) {
  const [geometry, setGeometry] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [edgeHandles, setEdgeHandles] = useState<
    Record<string, { sourceHandle?: string | null; targetHandle?: string | null }>
  >({});
  const [flow, setFlow] = useState<ReactFlowInstance<GraphNode> | null>(null);

  const nodes: GraphNode[] = definition.nodes.map((node) => {
    const entry = catalog.find((item) => item.operation === node.operation);
    return {
      id: node.id,
      type: 'etl',
      measured: geometry[node.id],
      position: node.position,
      selected: selected === node.id,
      data: {
        operation: node.operation,
        operationLabel: entry?.label || node.operation,
        label: node.label || entry?.label || node.operation,
        summary: nodeSummary(node, connectors, files),
        category: entry?.category || 'source',
        isOutput: definition.output === node.id,
        isPreviewed: !!previewNodeId && previewNodeId === node.id,
      },
    };
  });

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
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      label,
      markerEnd: { type: MarkerType.ArrowClosed },
    };
  });

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const operation =
      event.dataTransfer.getData(ETL_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain');
    if (!operation || !onAddOperation) return;
    const position = flow
      ? flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
      : undefined;
    onAddOperation(operation, position);
  }

  return (
    <div
      className="etl-diagram"
      aria-label="Diagramma ETL"
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        connectionMode={ConnectionMode.Loose}
        fitView
        minZoom={0.1}
        onInit={setFlow}
        onNodeClick={(_, node) => onSelect(node.id)}
        onNodesChange={(changes) => {
          // React Flow needs measured dimensions and empty change batches to finish fitView.
          // Keep this transient geometry out of the persisted graph.
          setGeometry((current) => {
            const next = { ...current };
            for (const change of changes) {
              if (change.type === 'dimensions' && change.dimensions)
                next[change.id] = change.dimensions;
              if (change.type === 'remove') delete next[change.id];
            }
            return next;
          });
          const updated = applyNodeChanges(changes, nodes);
          if (
            changes.some(
              (change) =>
                change.type === 'position' || change.type === 'remove',
            )
          ) {
            const ids = new Set(updated.map((node) => node.id));
            onChange(
              withResolvedOutput({
                ...definition,
                nodes: definition.nodes
                  .filter((node) => ids.has(node.id))
                  .map((node) => ({
                    ...node,
                    position: updated.find((item) => item.id === node.id)!
                      .position,
                  })),
                edges: definition.edges.filter(
                  (edge) => ids.has(edge.source) && ids.has(edge.target),
                ),
              }),
            );
          }
        }}
        onEdgesDelete={(deleted) =>
          onChange(
            withResolvedOutput({
              ...definition,
              edges: definition.edges.filter(
                (edge) => !deleted.some((item) => item.id === edge.id),
              ),
            }),
          )
        }
        onConnect={(connection) => {
          if (!connection.source || !connection.target) return;
          const next = connectNodes(
            definition,
            connection.source,
            connection.target,
          );
          const created = next.edges.find(
            (edge) =>
              edge.source === connection.source &&
              edge.target === connection.target &&
              !definition.edges.some((old) => old.id === edge.id),
          );
          if (created) {
            setEdgeHandles((current) => ({
              ...current,
              [created.id]: {
                sourceHandle: connection.sourceHandle,
                targetHandle: connection.targetHandle,
              },
            }));
          }
          onChange(next);
        }}
      >
        <FitOnAdd count={nodes.length} />
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}

function FitOnAdd({ count }: { count: number }) {
  const { fitView } = useReactFlow();
  const initialized = useNodesInitialized();
  const width = useStore((state) => state.width);
  useEffect(() => {
    if (initialized && count) void fitView({ padding: 0.2, duration: 150 });
  }, [initialized, count, width, fitView]);
  return null;
}
