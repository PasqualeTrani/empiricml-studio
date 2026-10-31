import { addElement, removeElements, CATALOG } from '../knowledge/geometry';
import type { Color, Point } from '../knowledge/types';
import { center, storeEndpoint } from './annotationGeometry';
import type { AnnotationEditContext } from './annotationEdits';
import type { useEtlDiagram } from './useEtlDiagram';
import type { useReactFlow } from '@xyflow/react';
import type { Dispatch, SetStateAction } from 'react';
export type AnnotationActionContext = AnnotationEditContext & {
  containerRef: ReturnType<typeof useEtlDiagram>['containerRef'];
  flow: ReturnType<typeof useReactFlow>;
  color: Color;
  selectedNode: string;
  selected: Set<string>;
  setColor: Dispatch<SetStateAction<Color>>;
};
export function add(
  kind: (typeof CATALOG)[number]['kind'],
  screen: Point | undefined,
  context: AnnotationActionContext,
) {
  const {
    interactive,
    containerRef,
    flow,
    color,
    current,
    anchors,
    selectedNode,
    history,
    setSelected,
  } = context;
  if (!interactive) return;
  const bounds = containerRef.current!.getBoundingClientRect();
  const point = flow.screenToFlowPosition(
    screen || {
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    },
  );
  const added = addElement(
    { version: 1, shapes: [], connections: [] },
    kind,
    point,
    color,
  );
  const next = current();
  const anchor = anchors[selectedNode];
  const shapes = added.shapes.map((item) => ({
    ...item,
    association: anchor
      ? {
          nodeId: selectedNode,
          offset: {
            x: item.x - center(anchor).x,
            y: item.y - center(anchor).y,
          },
        }
      : null,
  }));
  const connections = added.connections.map((item) => ({
    ...item,
    start: storeEndpoint(item.start, anchors),
    end: storeEndpoint(item.end, anchors),
    control: { x: item.control.x - point.x, y: item.control.y - point.y },
  }));
  history.change({
    shapes: [...next.shapes, ...shapes],
    connections: [...next.connections, ...connections],
  });
  setSelected(new Set([shapes[0]?.id || connections[0].id]));
  containerRef.current?.focus();
}
export function associate(
  id: string,
  nodeId: string,
  context: AnnotationActionContext,
) {
  const { projected, anchors, current, history } = context;
  const visible = projected.shapes.find((item) => item.id === id)!;
  const anchor = anchors[nodeId];
  const next = current();
  history.change({
    ...next,
    shapes: next.shapes.map((item) =>
      item.id === id
        ? {
            ...item,
            x: visible.x,
            y: visible.y,
            association: anchor
              ? {
                  nodeId,
                  offset: {
                    x: visible.x - center(anchor).x,
                    y: visible.y - center(anchor).y,
                  },
                }
              : null,
          }
        : item,
    ),
  });
}
export function remove(context: AnnotationActionContext) {
  const {
    interactive,
    current,
    projected,
    selected,
    history,
    anchors,
    setSelected,
  } = context;
  if (!interactive) return;
  const next = current();
  const removed = removeElements(projected, selected);
  const retained = new Set(removed.shapes.map((item) => item.id));
  history.change({
    shapes: next.shapes.filter((item) => retained.has(item.id)),
    connections: removed.connections.map((item) => {
      const original = next.connections.find((edge) => edge.id === item.id)!;
      return {
        ...original,
        start: storeEndpoint(item.start, anchors),
        end: storeEndpoint(item.end, anchors),
      };
    }),
  });
  setSelected(new Set());
}
