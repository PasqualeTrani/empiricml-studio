import type { CanvasContext } from './CanvasCatalog';
import {
  Background,
  BaseEdge,
  Controls,
  ReactFlow,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useExperimentFlow } from '../hooks/useExperimentFlow';
import {
  catalogItems,
  EXPERIMENT_DRAG_MIME,
  type CatalogKind,
  type PipelineEditor,
} from './CanvasCatalog';
import {
  experimentFlow,
  type CanvasController,
  type StageEdgeData,
} from './experimentFlow';
import {
  ExperimentFlowNode,
  ExperimentInteraction,
} from './ExperimentFlowNode';

function StageEdge({ id, data, markerEnd }: EdgeProps<Edge<StageEdgeData>>) {
  const y = data?.centerY ?? 0;
  const path = `M ${data?.sourceX ?? 0},${y} L ${data?.targetX ?? 0},${y}`;
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} />;
}

const nodeTypes = { component: ExperimentFlowNode };
const edgeTypes = { stage: StageEdge };

export function ExperimentCanvas({
  editor,
  laboratory,
  canvas,
}: {
  editor: PipelineEditor;
  laboratory: CanvasContext;
  canvas: CanvasController;
}) {
  const graph = experimentFlow(editor, canvas);
  const view = useExperimentFlow(
    graph.nodes,
    canvas,
    editor.busy,
    editor.readOnly,
  );
  const blocked = editor.busy || editor.readOnly || !!canvas.editing;
  return (
    <ExperimentInteraction.Provider value={view.interaction}>
      <div
        className="canvas-viewport"
        aria-label="Canvas esperimento"
        tabIndex={0}
        ref={view.container}
        onDragOver={(event) => {
          if (
            !blocked &&
            event.dataTransfer.types.includes(EXPERIMENT_DRAG_MIME)
          ) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (blocked) return;
          try {
            const { kind, name } = JSON.parse(
              event.dataTransfer.getData(EXPERIMENT_DRAG_MIME),
            ) as { kind: CatalogKind; name: string };
            if (
              !['transformer', 'feature', 'model', 'target'].includes(kind) ||
              (kind === 'target' && laboratory.problem === 'binary')
            )
              return;
            if (
              catalogItems(editor, kind).some(
                (item) => item.name === name && !item.disabled,
              )
            )
              canvas.add(kind, name);
          } catch {
            /* Ignore unrelated or malformed native drag payloads. */
          }
        }}
      >
        <ReactFlow
          nodes={view.nodes}
          edges={graph.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={view.onNodesChange}
          onNodeDragStart={view.start}
          onNodeDrag={view.drag}
          onNodeDragStop={view.stop}
          nodesDraggable={!blocked}
          nodesConnectable={false}
          edgesFocusable={false}
          nodesFocusable={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          disableKeyboardA11y
          minZoom={0.1}
          maxZoom={2}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          onPaneClick={() => {
            view.interaction.select('');
            view.setMenu(null);
          }}
        >
          <Background gap={20} />
          <Controls showInteractive={false} />
        </ReactFlow>
        {view.menu && (
          <div
            role="menu"
            aria-label="Menu elemento"
            className="experiment-context-menu"
            style={{ left: view.menu.x, top: view.menu.y }}
          >
            <button
              type="button"
              role="menuitem"
              autoFocus
              onClick={() => view.remove(view.menu!.id)}
            >
              Elimina Elemento
            </button>
          </div>
        )}
      </div>
    </ExperimentInteraction.Provider>
  );
}
