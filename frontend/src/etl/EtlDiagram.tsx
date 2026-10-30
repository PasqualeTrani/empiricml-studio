import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect } from 'react';
import { changeEtlNodes, connectEtlNodes } from './etlFlowChanges';
import { nodeTypes } from './EtlGraphNode';
import { EtlNodeDetails } from './EtlNodeDetails';
import { useEtlDiagram, type EtlDiagramProps } from './useEtlDiagram';

export function EtlDiagram(props: EtlDiagramProps) {
  const state = useEtlDiagram(props);
  const {
    onSelect,
    onEditNode,
    containerRef,
    setFlow,
    setSelectedEdge,
    setHoveredNodeId,
    contextMenu,
    setContextMenu,
    menuPosition,
    removeNode,
    removeEdge,
    nodes,
    edges,
    handleDrop,
  } = state;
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
        onNodesChange={(changes) => changeEtlNodes(changes, state)}
        onConnect={(connection) => connectEtlNodes(connection, state)}
      >
        <FitOnAdd count={nodes.length} />
        <Background />
        <Controls />
        <EtlNodeDetails state={state} />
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
  const height = useStore((state) => state.height);
  useEffect(() => {
    if (initialized && count)
      void fitView({
        padding: 0.2,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 0
          : 150,
      });
  }, [initialized, count, width, height, fitView]);
  return null;
}
