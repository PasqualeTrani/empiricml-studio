import { SelectionMode } from '@xyflow/react';
import type { DiagramTool } from './DiagramCatalog';
import type { EdgeChange, Node, NodeChange } from '@xyflow/react';
import { CATALOG, endpointPosition } from './geometry';
import type { Definition, Shape } from './types';
export function flowNodes(
  definition: Definition,
  selected: Set<string>,
  previous: Node[] = [],
): Node[] {
  return [
    ...definition.shapes.map((shape) => ({
      ...previous.find((node) => node.id === shape.id),
      id: shape.id,
      type: shape.kind === 'image' ? 'image' : 'shape',
      position: { x: shape.x, y: shape.y },
      width: shape.width,
      height: shape.height,
      style: { width: shape.width, height: shape.height },
      data: { shape },
      selected: selected.has(shape.id),
      ariaLabel:
        shape.kind === 'image'
          ? `Immagine: ${shape.text}`
          : `${CATALOG.find((item) => item.kind === shape.kind)?.label}: ${shape.text}`,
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

export function updateSelection(
  current: Set<string>,
  changes: (NodeChange | EdgeChange)[],
) {
  const next = new Set(current);
  for (const change of changes) {
    if (change.type !== 'select') continue;
    if (change.selected) next.add(change.id);
    else next.delete(change.id);
  }
  return next;
}

export function applyGeometryChanges(
  definition: Definition,
  changes: NodeChange[],
) {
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
        shapes: next.shapes.map((item) => resizeShape(item, change)),
      };
  }
  return next;
}

function resizeShape(
  item: Shape,
  change: Extract<NodeChange, { type: 'dimensions' }>,
) {
  if (item.id !== change.id) return item;
  const { width, height } = change.dimensions!;
  return { ...item, width, height: item.kind === 'circle' ? width : height };
}

export function navigationOptions(tool: DiagramTool) {
  const locked = tool === 'lock';
  const interactive = tool === 'select';
  return {
    panOnDrag: locked ? false : tool === 'hand' ? true : [1],
    panActivationKeyCode: locked ? null : 'Space',
    zoomActivationKeyCode: locked ? null : 'Meta',
    zoomOnScroll: !locked,
    zoomOnPinch: !locked,
    zoomOnDoubleClick: !locked,
    panOnScroll: !locked,
    selectionOnDrag: interactive,
    selectionMode: SelectionMode.Partial,
    selectionKeyCode: null,
    multiSelectionKeyCode: ['Shift', 'Control', 'Meta'],
    autoPanOnNodeFocus: false,
    nodesFocusable: interactive,
    edgesFocusable: interactive,
    disableKeyboardA11y: !interactive,
  };
}
