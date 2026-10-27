import {
  applyNodeChanges,
  useReactFlow,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import type { ConnectionFlowEdge } from './ConnectionEdge';
import { type DiagramTool } from './DiagramCatalog';
import {
  applyGeometryChanges,
  flowNodes,
  updateSelection,
} from './diagramFlow';
import { CATALOG, addElement } from './geometry';
import {
  COLORS,
  type Color,
  type Connection,
  type Definition,
  type Shape,
} from './types';
import { useDiagramHistory } from './useDiagramHistory';
export function useDiagramCanvas({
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
  const changeNodes = (changes: NodeChange[]): void =>
    applyCanvasChanges(changes, {
      setSelected,
      setNodes,
      interactive,
      history,
    });
  const edges: ConnectionFlowEdge[] = history.value.connections.map((edge) => ({
    id: edge.id,
    type: 'connection',
    source: `anchor:${edge.id}:start`,
    target: `anchor:${edge.id}:end`,
    data: { connection: edge },
    selected: selected.has(edge.id),
    ariaLabel: CATALOG.find((item) => item.kind === edge.kind)?.label,
  }));
  const add = (
    kind: (typeof CATALOG)[number]['kind'],
    screen?: { x: number; y: number },
  ): void =>
    addDiagramElement(
      kind,
      { locked, canvas, flow, history, color, setTool, setSelected },
      screen,
    );

  return {
    history,
    selected,
    setSelected,
    color,
    setColor,
    locked,
    setLocked,
    tool,
    setTool,
    nodes,
    setNodes,
    canvas,
    fitInitially,
    flow,
    interactive,
    shape,
    connection,
    changeNodes,
    edges,
    add,
  };
}

type AddContext = Pick<
  ReturnType<typeof useDiagramCanvas>,
  'locked' | 'canvas' | 'flow' | 'history' | 'color' | 'setTool' | 'setSelected'
>;
function addDiagramElement(
  kind: (typeof CATALOG)[number]['kind'],
  context: AddContext,
  screen?: { x: number; y: number },
) {
  const { locked, canvas, flow, history, color, setTool, setSelected } =
    context;
  if (locked) return;
  const bounds = canvas.current!.getBoundingClientRect();
  const point = flow.screenToFlowPosition(
    screen || {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    },
  );
  const next = addElement(history.current(), kind, point, color);
  const added = ['arrow', 'curved-arrow', 'line', 'curved-line'].includes(kind)
    ? next.connections.at(-1)?.id
    : next.shapes.at(-1)?.id;
  history.change(next);
  setTool('select');
  if (added) setSelected(new Set([added]));
  canvas.current?.focus();
}

function applyCanvasChanges(
  changes: NodeChange[],
  {
    setSelected,
    setNodes,
    interactive,
    history,
  }: Pick<
    ReturnType<typeof useDiagramCanvas>,
    'setSelected' | 'setNodes' | 'interactive' | 'history'
  >,
) {
  if (changes.some((change) => change.type === 'select'))
    setSelected((current) => updateSelection(current, changes));
  setNodes((current) => applyNodeChanges(changes, current));
  if (!interactive) return;
  history.change(applyGeometryChanges(history.current(), changes));
}
