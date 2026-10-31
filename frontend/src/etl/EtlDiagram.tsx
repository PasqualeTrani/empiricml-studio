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
import { changeEtlNodes } from './etlFlowChanges';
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
    setHoveredNodeId,
    contextMenu,
    setContextMenu,
    menuPosition,
    removeNode,
    nodes,
    edges,
    handleDrop,
  } = state;
  return (
    <div
      ref={containerRef}
      className="etl-diagram"
      aria-label="Diagramma ETL"
      tabIndex={0}
      onKeyDown={(event) => diagramKeyboard(event, state)}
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
        nodesConnectable={false}
        edgesFocusable={false}
        edgesReconnectable={false}
        fitView
        minZoom={0.1}
        onInit={setFlow}
        onPaneClick={() => {
          setContextMenu(null);
        }}
        onMoveStart={() => setContextMenu(null)}
        onNodeClick={(_, node) => {
          setContextMenu(null);
          onSelect(node.id);
        }}
        onNodeDoubleClick={(_, node) => {
          setHoveredNodeId(null);
          setContextMenu(null);
          if (!state.readOnly) onEditNode?.(node.id);
        }}
        onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
        onNodeMouseLeave={(_, node) =>
          setHoveredNodeId((current) => (current === node.id ? null : current))
        }
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          event.stopPropagation();
          setHoveredNodeId(null);
          onSelect(node.id);
          if (!state.readOnly)
            setContextMenu({
              kind: 'node',
              id: node.id,
              ...menuPosition(event),
            });
        }}
        onNodesChange={(changes) => changeEtlNodes(changes, state)}
        onNodeDragStop={(_, node) => state.finishDrag(node)}
      >
        <FitOnAdd
          count={nodes.length}
          layoutKey={JSON.stringify(
            state.definition.nodes.map((node) => node.position),
          )}
        />
        <Background />
        <Controls showInteractive={false} />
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
              removeNode(contextMenu.id);
              setContextMenu(null);
            }}
          >
            Elimina nodo
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              state.moveNode(contextMenu.id, -1);
              setContextMenu(null);
            }}
          >
            Sposta prima (Alt+←)
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              state.moveNode(contextMenu.id, 1);
              setContextMenu(null);
            }}
          >
            Sposta dopo (Alt+→)
          </button>
        </div>
      )}
    </div>
  );
}

function FitOnAdd({ count, layoutKey }: { count: number; layoutKey: string }) {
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
  }, [initialized, count, layoutKey, width, height, fitView]);
  return null;
}

function diagramKeyboard(
  event: import('react').KeyboardEvent,
  state: ReturnType<typeof useEtlDiagram>,
) {
  if (event.key === 'Escape') state.setContextMenu(null);
  const target = event.target as HTMLElement;
  if (
    target.closest('input, textarea, select, [contenteditable="true"]') ||
    state.readOnly
  )
    return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    event.stopPropagation();
    state.removeNode(state.selected);
  }
  if (
    event.altKey &&
    ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)
  ) {
    event.preventDefault();
    event.stopPropagation();
    state.moveNode(
      state.selected,
      ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1,
    );
  }
}
