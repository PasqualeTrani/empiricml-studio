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
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { AlertCircle } from 'lucide-react';
import { NodeTooltip } from './NodeTooltip';
import { ETL_DRAG_MIME } from './EtlCatalog';
import {
  PERIMETER_HANDLES,
  connectNodes,
  resolveEdgeHandles,
  withResolvedOutput,
  type PerimeterHandle,
} from './etlGraphHelpers';
import { nodeDetails } from './nodeSummary';
import type {
  ProjectDataset,
  EtlDefinition,
  EtlOperation,
  EtlNodeSchema,
} from './types';

type GraphNodeData = {
  label: string;
  issue?: string;
  category: string;
  onHover: (id: string) => void;
  onLeave: (id: string) => void;
  onEdit: (id: string) => void;
  onContext: (event: ReactMouseEvent, id: string) => void;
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

function DiagramNode({ id, data }: NodeProps<GraphNode>) {
  return (
    <div
      className={`etl-diagram-node etl-category-${data.category} ${data.issue ? 'etl-node-incomplete' : ''}`}
      tabIndex={0}
      onFocus={() => data.onHover(id)}
      onBlur={() => data.onLeave(id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.stopPropagation();
          data.onEdit(id);
        }
      }}
      onMouseEnter={() => data.onHover(id)}
      onMouseLeave={() => data.onLeave(id)}
      onDoubleClick={(event) => {
        event.stopPropagation();
        data.onEdit(id);
      }}
      onContextMenu={(event) => data.onContext(event, id)}
    >
      {PERIMETER_HANDLES.map((handle) => (
        <Handle
          key={handle}
          id={handle}
          type="source"
          position={HANDLE_POSITIONS[handle]}
          className={`etl-handle etl-handle-${handle}`}
        />
      ))}
      <strong className="etl-diagram-node-title">
        {data.issue && <AlertCircle size={16} aria-label={data.issue} />}
        <span>{data.label}</span>
      </strong>
    </div>
  );
}

const nodeTypes = { etl: DiagramNode };

export function EtlDiagram({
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
}: {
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
}) {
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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setContextMenu(null);
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        selectedEdge &&
        definition.edges.some((edge) => edge.id === selectedEdge)
      ) {
        event.preventDefault();
        removeEdge(selectedEdge);
      } else if (
        selected &&
        definition.nodes.some((node) => node.id === selected)
      ) {
        event.preventDefault();
        removeNode(selected);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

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

  const hoveredNode =
    !contextMenu && hoveredNodeId
      ? definition.nodes.find((item) => item.id === hoveredNodeId)
      : undefined;
  const hoveredOperation = hoveredNode
    ? catalog.find((item) => item.operation === hoveredNode.operation)
    : undefined;
  const hoveredDetails = hoveredNode
    ? nodeDetails(hoveredNode, hoveredOperation, datasets)
    : [];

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
      ref={containerRef}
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
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={null}
        fitView
        minZoom={0.1}
        onInit={setFlow}
        onPaneClick={() => {
          setSelectedEdge('');
          setContextMenu(null);
        }}
        onMoveStart={() => setContextMenu(null)}
        onNodeClick={(_, node) => {
          setSelectedEdge('');
          setContextMenu(null);
          onSelect(node.id);
        }}
        onNodeDoubleClick={(_, node) => {
          setHoveredNodeId(null);
          setContextMenu(null);
          onEditNode?.(node.id);
        }}
        onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
        onNodeMouseLeave={(_, node) =>
          setHoveredNodeId((current) => (current === node.id ? null : current))
        }
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          event.stopPropagation();
          setHoveredNodeId(null);
          setSelectedEdge('');
          onSelect(node.id);
          setContextMenu({
            kind: 'node',
            id: node.id,
            ...menuPosition(event),
          });
        }}
        onEdgeClick={(_, edge) => {
          setSelectedEdge(edge.id);
          setContextMenu(null);
          onSelect('');
        }}
        onEdgeContextMenu={(event, edge) => {
          event.preventDefault();
          event.stopPropagation();
          setHoveredNodeId(null);
          setSelectedEdge(edge.id);
          onSelect('');
          setContextMenu({
            kind: 'edge',
            id: edge.id,
            ...menuPosition(event),
          });
        }}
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
        {hoveredNode && (
          <NodeTooltip
            position={hoveredNode.position}
            nodeWidth={geometry[hoveredNode.id]?.width || 180}
            label={`Dettagli ${hoveredNode.label || hoveredOperation?.label || hoveredNode.operation}`}
          >
            <div className="etl-node-tooltip-header">
              <strong>
                {hoveredNode.label ||
                  hoveredOperation?.label ||
                  hoveredNode.operation}
              </strong>
              <span className="etl-node-tooltip-op">
                {hoveredOperation?.label || hoveredNode.operation}
              </span>
            </div>
            {(definition.output === hoveredNode.id ||
              (!!previewNodeId && previewNodeId === hoveredNode.id)) && (
              <div className="etl-node-badges">
                {definition.output === hoveredNode.id && (
                  <span className="etl-node-badge etl-badge-output">
                    Output finale
                  </span>
                )}
                {!!previewNodeId && previewNodeId === hoveredNode.id && (
                  <span className="etl-node-badge etl-badge-preview">
                    In anteprima
                  </span>
                )}
              </div>
            )}
            {schemas[hoveredNode.id]?.issue && (
              <p>
                {hoveredNode.configured === false
                  ? 'Da configurare'
                  : 'Configurazione non valida'}
              </p>
            )}
            <dl className="etl-node-tooltip-list">
              {hoveredDetails.map((item) => (
                <div key={item.label} className="etl-node-tooltip-row">
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </NodeTooltip>
        )}
      </ReactFlow>
      {contextMenu && (
        <div
          className="etl-context-menu"
          role="menu"
          aria-label="Azioni elemento ETL"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (contextMenu.kind === 'node') removeNode(contextMenu.id);
              else removeEdge(contextMenu.id);
              setContextMenu(null);
            }}
          >
            {contextMenu.kind === 'node'
              ? 'Elimina nodo'
              : 'Elimina connessione'}
          </button>
        </div>
      )}
    </div>
  );
}

function FitOnAdd({ count }: { count: number }) {
  const { fitView } = useReactFlow();
  const initialized = useNodesInitialized();
  const width = useStore((state) => state.width);
  useEffect(() => {
    if (initialized && count)
      void fitView({
        padding: 0.2,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 0
          : 150,
      });
  }, [initialized, count, width, fitView]);
  return null;
}
