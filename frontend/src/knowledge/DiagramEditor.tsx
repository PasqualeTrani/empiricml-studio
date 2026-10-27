import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type EdgeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ConnectionEdge } from './ConnectionEdge';
import { DiagramCatalog } from './DiagramCatalog';
import { DiagramContext } from './DiagramContext';
import { updateSelection, navigationOptions } from './diagramFlow';
import { CATALOG, removeElements, textTarget } from './geometry';
import { ShapeNode } from './ShapeNode';
import { type Color, type Definition } from './types';
import { useDiagramCanvas } from './useDiagramCanvas';

function AnchorNode() {
  return (
    <>
      <Handle type="source" position={Position.Top} />
      <Handle type="target" position={Position.Top} />
    </>
  );
}
const nodeTypes = { shape: ShapeNode, anchor: AnchorNode };
const edgeTypes = { connection: ConnectionEdge };

export default function DiagramEditor(props: {
  initial: Definition;
  onChange: (definition: Definition) => void;
}) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function Canvas({
  initial,
  onChange,
}: {
  initial: Definition;
  onChange: (definition: Definition) => void;
}) {
  const state = useDiagramCanvas({ initial, onChange });
  const {
    history,
    selected,
    setSelected,
    color,
    locked,
    setLocked,
    tool,
    setTool,
    nodes,
    canvas,
    fitInitially,
    interactive,
    shape,
    connection,
    changeNodes,
    edges,
    add,
  } = state;
  return (
    <DiagramContext.Provider
      value={{
        definition: history.value,
        interactive,
        shape,
        connection,
        begin: history.begin,
        end: history.end,
      }}
    >
      <div
        ref={canvas}
        className={`diagram-canvas ${tool === 'hand' ? 'diagram-hand-mode' : ''} ${locked ? 'diagram-locked' : ''}`}
        tabIndex={0}
        role="region"
        aria-label="Canvas schema"
        onKeyDown={(event) => handleDiagramKey(event, state)}
        onDragOver={(event) => {
          if (!interactive) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(event) => {
          if (!interactive) return;
          event.preventDefault();
          const kind = event.dataTransfer.getData(
            'application/knowledge-element',
          );
          const item = CATALOG.find((candidate) => candidate.kind === kind);
          if (item) add(item.kind, { x: event.clientX, y: event.clientY });
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={interactive}
          nodesConnectable={false}
          elementsSelectable={interactive}
          {...navigationOptions(tool)}
          onNodesChange={changeNodes}
          onEdgesChange={(changes: EdgeChange[]) =>
            interactive &&
            setSelected((current) => updateSelection(current, changes))
          }
          onPaneClick={() => interactive && setSelected(new Set())}
          onNodeDragStart={history.begin}
          onNodeDragStop={history.end}
          deleteKeyCode={null}
          elevateEdgesOnSelect
          minZoom={0.1}
          maxZoom={4}
          fitView={fitInitially.current}
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
          colorMode="dark"
          ariaLabelConfig={{
            'controls.zoomIn.ariaLabel': 'Aumenta zoom',
            'controls.zoomOut.ariaLabel': 'Riduci zoom',
            'controls.fitView.ariaLabel': 'Adatta alla vista',
          }}
        >
          <Background />
          <div inert={locked} aria-disabled={locked}>
            <Controls
              position="bottom-left"
              showInteractive={false}
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            />
          </div>
        </ReactFlow>
        <DiagramHistory history={history} interactive={interactive} />
        <DiagramCatalog
          color={color}
          setColor={(next) => changeDiagramColor(next, state)}
          locked={locked}
          setLocked={setLocked}
          tool={tool}
          setTool={setTool}
          add={add}
          selected={
            selected.size === 1
              ? [...history.value.shapes, ...history.value.connections].find(
                  (item) => selected.has(item.id),
                )
              : undefined
          }
          definition={history.value}
          updateShape={shape}
          updateConnection={connection}
        />
      </div>
    </DiagramContext.Provider>
  );
}

function handleDiagramKey(
  event: import('react').KeyboardEvent,
  {
    interactive,
    history,
    selected,
    setSelected,
  }: Pick<
    ReturnType<typeof useDiagramCanvas>,
    'interactive' | 'history' | 'selected' | 'setSelected'
  >,
) {
  if (!interactive || textTarget(event.target)) return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    history.change(removeElements(history.current(), selected));
    setSelected(new Set());
  }
  if (commandKey(event) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) history.redo();
    else history.undo();
  }
  if (commandKey(event) && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    history.redo();
  }
}

function commandKey(event: import('react').KeyboardEvent) {
  return event.ctrlKey || event.metaKey;
}

function changeDiagramColor(
  next: Color,
  {
    interactive,
    setColor,
    history,
    selected,
  }: Pick<
    ReturnType<typeof useDiagramCanvas>,
    'interactive' | 'setColor' | 'history' | 'selected'
  >,
) {
  if (!interactive) return;
  setColor(next);
  const current = history.current();
  history.change({
    ...current,
    shapes: current.shapes.map((item) =>
      selected.has(item.id) ? { ...item, color: next } : item,
    ),
    connections: current.connections.map((item) =>
      selected.has(item.id) ? { ...item, color: next } : item,
    ),
  });
}

function DiagramHistory({
  history,
  interactive,
}: Pick<ReturnType<typeof useDiagramCanvas>, 'history' | 'interactive'>) {
  return (
    <div className="diagram-history">
      <button
        type="button"
        className="btn-secondary"
        disabled={!interactive || !history.canUndo}
        onClick={() => interactive && history.undo()}
      >
        Annulla
      </button>
      <button
        type="button"
        className="btn-secondary"
        disabled={!interactive || !history.canRedo}
        onClick={() => interactive && history.redo()}
      >
        Ripeti
      </button>
    </div>
  );
}
