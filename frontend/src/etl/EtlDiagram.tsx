import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  useNodesInitialized,
  useStore,
  type NodeProps,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useState } from 'react';
import { Database, GitMerge, Columns3 } from 'lucide-react';
import { nodeSummary } from './nodeSummary';
import type {
  Connector,
  SourceFile,
  EtlDefinition,
  EtlOperation,
} from './types';

type GraphNode = Node<{
  label: string;
  operation: string;
  summary: string;
  category: string;
}>;
function DiagramNode({ data }: NodeProps<GraphNode>) {
  return (
    <div className={`etl-diagram-node etl-category-${data.category}`}>
      {data.operation === 'join' ? (
        <>
          <Handle
            type="target"
            position={Position.Left}
            id="left"
            style={{ top: '30%' }}
          />
          <Handle
            type="target"
            position={Position.Left}
            id="right"
            style={{ top: '70%' }}
          />
        </>
      ) : (
        data.operation !== 'extract' && (
          <Handle type="target" position={Position.Left} id="input" />
        )
      )}
      <strong>
        {data.operation === 'extract' ? (
          <Database size={20} aria-hidden="true" />
        ) : data.category === 'join' ? (
          <GitMerge size={20} aria-hidden="true" />
        ) : (
          <Columns3 size={20} aria-hidden="true" />
        )}{' '}
        {data.label}
      </strong>
      <small>{data.summary || data.operation}</small>
      <Handle type="source" position={Position.Right} />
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
  onSelect,
  onChange,
}: {
  definition: EtlDefinition;
  catalog: EtlOperation[];
  connectors: Connector[];
  files: SourceFile[];
  selected: string;
  onSelect: (id: string) => void;
  onChange: (definition: EtlDefinition) => void;
}) {
  const [geometry, setGeometry] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const nodes: GraphNode[] = definition.nodes.map((node) => ({
    id: node.id,
    type: 'etl',
    measured: geometry[node.id],
    position: node.position,
    selected: selected === node.id,
    data: {
      operation: node.operation,
      label:
        node.label ||
        catalog.find((item) => item.operation === node.operation)?.label ||
        node.operation,
      summary: nodeSummary(node, connectors, files),
      category:
        catalog.find((item) => item.operation === node.operation)?.category ||
        'source',
    },
  }));
  return (
    <div className="etl-diagram" aria-label="Diagramma ETL">
      <ReactFlow
        nodes={nodes}
        edges={definition.edges.map((edge) => ({
          ...edge,
          targetHandle: edge.port,
          markerEnd: { type: MarkerType.ArrowClosed },
        }))}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.1}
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
            onChange({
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
            });
          }
        }}
        onEdgesDelete={(edges) =>
          onChange({
            ...definition,
            edges: definition.edges.filter(
              (edge) => !edges.some((item) => item.id === edge.id),
            ),
          })
        }
        onConnect={(connection) => {
          if (connection.source === connection.target) return;
          onChange({
            ...definition,
            edges: [
              ...definition.edges,
              {
                id: crypto.randomUUID(),
                source: connection.source,
                target: connection.target,
                port: (connection.targetHandle || 'input') as
                  'input' | 'left' | 'right',
              },
            ],
          });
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
