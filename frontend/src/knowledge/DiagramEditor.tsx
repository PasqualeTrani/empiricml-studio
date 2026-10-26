import { useEffect, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  useReactFlow,
  applyNodeChanges,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ShapeNode } from './ShapeNode';
import { ConnectionEdge, type ConnectionFlowEdge } from './ConnectionEdge';
import { DiagramContext } from './DiagramContext';
import { DiagramCatalog, type DiagramTool } from './DiagramCatalog';
import {
  addElement,
  CATALOG,
  endpointPosition,
  removeElements,
  textTarget,
} from './geometry';
import { useDiagramHistory } from './useDiagramHistory';
import {
  COLORS,
  type Color,
  type Connection,
  type Definition,
  type Shape,
} from './types';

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

function flowNodes(
  definition: Definition,
  selected: Set<string>,
  previous: Node[] = [],
): Node[] {
  return [
    ...definition.shapes.map((shape) => ({
      ...previous.find((node) => node.id === shape.id),
      id: shape.id,
      type: 'shape',
      position: { x: shape.x, y: shape.y },
      width: shape.width,
      height: shape.height,
      style: { width: shape.width, height: shape.height },
      data: { shape },
      selected: selected.has(shape.id),
      ariaLabel: `${CATALOG.find((item) => item.kind === shape.kind)?.label}: ${shape.text}`,
    })),
    ...definition.connections.flatMap((edge) =>
      (['start', 'end'] as const).map((part) => ({
        ...previous.find((node) => node.id === `anchor:${edge.id}:${part}`),
        id: `anchor:${edge.id}:${part}`,
        type: 'anchor',
        position: endpointPosition(edge[part], definition.shapes),
        data: {},
        width: 1,
        height: 1,
        style: {
          opacity: 0,
          width: 1,
          height: 1,
          pointerEvents: 'none' as const,
        },
        selectable: false,
        draggable: false,
        focusable: false,
      })),
    ),
  ];
}

function updateSelection(
  current: Set<string>,
  changes: (NodeChange | EdgeChange)[],
) {
  let next = new Set(current);
  for (const change of changes) {
    if (change.type !== 'select') continue;
    if (change.selected) next = new Set([change.id]);
    else next.delete(change.id);
  }
  return next;
}

function applyGeometryChanges(definition: Definition, changes: NodeChange[]) {
  let next = definition;
  for (const change of changes) {
    if (change.type === 'position' && change.position)
      next = {
        ...next,
        shapes: next.shapes.map((item) =>
          item.id === change.id ? { ...item, ...change.position } : item,
        ),
      };
    if (
      change.type === 'dimensions' &&
      change.dimensions &&
      change.resizing !== undefined
    )
      next = {
        ...next,
        shapes: next.shapes.map((item) => {
          if (item.id !== change.id) return item;
          const { width, height } = change.dimensions!;
          return {
            ...item,
            width,
            height: item.kind === 'circle' ? width : height,
          };
        }),
      };
  }
  return next;
}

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
  const history = useDiagramHistory(initial, onChange);
  const [selected, setSelected] = useState(new Set<string>());
  const [color, setColor] = useState<Color>(COLORS[0]);
  const [locked, setLocked] = useState(false);
  const [tool, setTool] = useState<DiagramTool>('select');
  const [nodes, setNodes] = useState<Node[]>(() =>
    flowNodes(initial, selected),
  );
  const canvas = useRef<HTMLDivElement>(null);
  const fitInitially = useRef(
    initial.shapes.length > 0 || initial.connections.length > 0,
  );
  const flow = useReactFlow();
  const interactive = !locked && tool === 'select';
  useEffect(() => {
    setNodes((previous) => flowNodes(history.value, selected, previous));
  }, [history.value, selected]);
  const shape = (id: string, update: Partial<Shape>) => {
    if (locked) return;
    const current = history.current();
    history.change({
      ...current,
      shapes: current.shapes.map((item) =>
        item.id === id ? { ...item, ...update } : item,
      ),
    });
  };
  const connection = (id: string, update: Partial<Connection>) => {
    if (locked) return;
    const current = history.current();
    history.change({
      ...current,
      connections: current.connections.map((item) =>
        item.id === id ? { ...item, ...update } : item,
      ),
    });
  };
  function changeNodes(changes: NodeChange[]) {
    if (changes.some((change) => change.type === 'select'))
      setSelected((current) => updateSelection(current, changes));
    setNodes((current) => applyNodeChanges(changes, current));
    if (!interactive) return;
    history.change(applyGeometryChanges(history.current(), changes));
  }
  const edges: ConnectionFlowEdge[] = history.value.connections.map((edge) => ({
    id: edge.id,
    type: 'connection',
    source: `anchor:${edge.id}:start`,
    target: `anchor:${edge.id}:end`,
    data: { connection: edge },
    selected: selected.has(edge.id),
    ariaLabel: CATALOG.find((item) => item.kind === edge.kind)?.label,
  }));
  function add(
    kind: (typeof CATALOG)[number]['kind'],
    screen?: { x: number; y: number },
  ) {
    if (locked) return;
    const bounds = canvas.current!.getBoundingClientRect();
    const point = flow.screenToFlowPosition(
      screen || {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      },
    );
    const next = addElement(history.current(), kind, point, color);
    const added = ['arrow', 'curved-arrow', 'line', 'curved-line'].includes(
      kind,
    )
      ? next.connections.at(-1)?.id
      : next.shapes.at(-1)?.id;
    history.change(next);
    setTool('select');
    if (added) setSelected(new Set([added]));
    canvas.current?.focus();
  }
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
        onKeyDown={(event) => {
          if (locked || textTarget(event.target)) return;
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            history.change(removeElements(history.current(), selected));
            setSelected(new Set());
          }
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === 'z'
          ) {
            event.preventDefault();
            if (event.shiftKey) history.redo();
            else history.undo();
          }
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === 'y'
          ) {
            event.preventDefault();
            history.redo();
          }
        }}
        onDragOver={(event) => {
          if (locked) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(event) => {
          if (locked) return;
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
          panOnDrag={true}
          onNodesChange={changeNodes}
          onEdgesChange={(changes: EdgeChange[]) =>
            setSelected((current) => updateSelection(current, changes))
          }
          onNodeClick={(_, node) => {
            if (interactive && node.type === 'shape')
              setSelected(new Set([node.id]));
          }}
          onEdgeClick={(_, edge) => {
            if (interactive) setSelected(new Set([edge.id]));
          }}
          onPaneClick={() => setSelected(new Set())}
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
          <Controls
            position="bottom-left"
            showInteractive={false}
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          />
        </ReactFlow>
        <div className="diagram-history">
          <button
            type="button"
            className="btn-secondary"
            disabled={locked || !history.canUndo}
            onClick={history.undo}
          >
            Annulla
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={locked || !history.canRedo}
            onClick={history.redo}
          >
            Ripeti
          </button>
        </div>
        <DiagramCatalog
          color={color}
          setColor={(next) => {
            if (locked) return;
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
          }}
          locked={locked}
          setLocked={setLocked}
          tool={tool}
          setTool={setTool}
          add={add}
          selected={[
            ...history.value.shapes,
            ...history.value.connections,
          ].find((item) => selected.has(item.id))}
          definition={history.value}
          updateShape={shape}
          updateConnection={connection}
        />
      </div>
    </DiagramContext.Provider>
  );
}
