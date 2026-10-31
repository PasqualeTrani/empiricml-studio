import { annotationFlow } from './annotationFlow';
import {
  add as addAnnotation,
  associate as associateAnnotation,
  remove as removeAnnotations,
} from './annotationActions';
import {
  keyDown as annotationKeyDown,
  changeColor as changeAnnotationColor,
} from './annotationCommands';
import {
  shape as editShape,
  connection as editConnection,
  changeNodes as editNodes,
} from './annotationEdits';
import { useEffect, useRef, useState } from 'react';
import { useReactFlow, type Node, type NodeChange } from '@xyflow/react';
import { useDiagramHistory } from '../knowledge/useDiagramHistory';
import { CATALOG } from '../knowledge/geometry';
import type { DiagramTool } from '../knowledge/DiagramCatalog';
import type {
  Color,
  Connection,
  Definition,
  Point,
  Shape,
} from '../knowledge/types';
import {
  detachMissingNodes,
  EMPTY_ANNOTATIONS,
  nodeAnchors,
  projectAnnotations,
  type EtlAnnotations,
  type NodeAnchors,
} from './annotationGeometry';
import type { useEtlDiagram } from './useEtlDiagram';

export function useEtlAnnotations(
  state: ReturnType<typeof useEtlDiagram>,
  active: boolean,
) {
  const {
    savedDefinition,
    definition,
    positions,
    selected: selectedNode,
    onAnnotationsChange,
    containerRef,
  } = state;
  const [selected, setSelected] = useState(new Set<string>());
  const [color, setColor] = useState<Color>('#EBD4CB');
  const [tool, setTool] = useState<DiagramTool>('select');
  const flow = useReactFlow();
  const anchors = nodeAnchors(definition, positions);
  const lastAnchors = useRef<NodeAnchors>({});
  Object.assign(lastAnchors.current, anchors);
  const sanitize = (value: EtlAnnotations) =>
    detachMissingNodes(value, anchors, lastAnchors.current);
  const publish = (annotations: EtlAnnotations) =>
    onAnnotationsChange(sanitize(annotations));
  const history = useDiagramHistory(
    savedDefinition.annotations || EMPTY_ANNOTATIONS,
    publish,
  );
  const current = () => sanitize(history.current());
  const value = sanitize(history.value);
  const projected = projectAnnotations(value, anchors);
  const interactive = active && tool === 'select' && !state.readOnly;
  const locked = active && tool === 'lock';
  const [measured, setMeasured] = useState<Node[]>([]);
  // Graph deletion is not an annotation undo operation.
  useEffect(() => {
    const annotations = savedDefinition.annotations;
    if (!annotations) return;
    const next = sanitize(annotations);
    history.replace(next);
    if (JSON.stringify(next) !== JSON.stringify(annotations)) publish(next);
  }, [savedDefinition.annotations, savedDefinition.nodes]);
  const drawing: Definition = {
    ...projected,
    shapes: projected.shapes.slice(0, value.shapes.length),
  };
  const { nodes, edges } = annotationFlow({
    drawing,
    projected,
    selected,
    measured,
    interactive,
  });

  const edits = {
    interactive,
    current,
    history,
    projected,
    drawing,
    anchors,
    nodes,
    setMeasured,
    setSelected,
  };
  const shape = (id: string, update: Partial<Shape>) =>
    editShape(id, update, edits);
  const connection = (id: string, update: Partial<Connection>) =>
    editConnection(id, update, edits);
  const changeNodes = (changes: NodeChange[]) => editNodes(changes, edits);
  const actions = {
    ...edits,
    containerRef,
    flow,
    color,
    selectedNode,
    selected,
    setColor,
  };
  const add = (kind: (typeof CATALOG)[number]['kind'], screen?: Point) =>
    addAnnotation(kind, screen, actions);
  const associate = (id: string, nodeId: string) =>
    associateAnnotation(id, nodeId, actions);
  const remove = () => removeAnnotations(actions);
  const keyDown = (event: React.KeyboardEvent) =>
    annotationKeyDown(event, actions);
  const changeColor = (next: Color) => changeAnnotationColor(next, actions);

  return {
    history,
    selected,
    setSelected,
    color,
    changeColor,
    tool,
    setTool,
    locked,
    interactive,
    nodes,
    edges,
    projected,
    shape,
    connection,
    changeNodes,
    add,
    associate,
    remove,
    keyDown,
    value,
  };
}
