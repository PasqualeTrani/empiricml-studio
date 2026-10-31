import { applyNodeChanges, type Node, type NodeChange } from '@xyflow/react';
import type { Dispatch, SetStateAction } from 'react';
import {
  applyGeometryChanges,
  updateSelection,
} from '../knowledge/diagramFlow';
import type { Connection, Definition, Shape } from '../knowledge/types';
import type { useDiagramHistory } from '../knowledge/useDiagramHistory';
import {
  center,
  connectionMidpoint,
  storeEndpoint,
  type EtlAnnotations,
  type NodeAnchors,
} from './annotationGeometry';
export type AnnotationEditContext = {
  interactive: boolean;
  current: () => EtlAnnotations;
  history: ReturnType<typeof useDiagramHistory<EtlAnnotations>>;
  projected: Definition;
  drawing: Definition;
  anchors: NodeAnchors;
  nodes: Node[];
  setMeasured: Dispatch<SetStateAction<Node[]>>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
};
export function shape(
  id: string,
  update: Partial<Shape>,
  context: AnnotationEditContext,
) {
  const { interactive, current, history, projected, anchors } = context;
  if (!interactive) return;
  const next = current();
  history.change({
    ...next,
    shapes: next.shapes.map((item) => {
      if (item.id !== id) return item;
      const result = { ...item, ...update };
      const anchor = item.association && anchors[item.association.nodeId];
      if (
        anchor &&
        item.association &&
        (update.x !== undefined || update.y !== undefined)
      ) {
        const origin = center(anchor);
        const visible = projected.shapes.find(
          (candidate) => candidate.id === id,
        )!;
        result.association = {
          ...item.association,
          offset: {
            x: (update.x ?? visible.x) - origin.x,
            y: (update.y ?? visible.y) - origin.y,
          },
        };
      }
      return result;
    }),
  });
}
export function connection(
  id: string,
  update: Partial<Connection>,
  context: AnnotationEditContext,
) {
  const { interactive, current, history, projected, anchors } = context;
  if (!interactive) return;
  const next = current();
  history.change({
    ...next,
    connections: next.connections.map((item) => {
      if (item.id !== id) return item;
      const visible = {
        ...projected.connections.find((candidate) => candidate.id === id)!,
        ...update,
      };
      const midpoint = connectionMidpoint(
        visible.start,
        visible.end,
        projected.shapes,
      );
      return {
        ...item,
        ...update,
        start: storeEndpoint(visible.start, anchors),
        end: storeEndpoint(visible.end, anchors),
        control: update.control
          ? {
              x: update.control.x - midpoint.x,
              y: update.control.y - midpoint.y,
            }
          : item.control,
      };
    }),
  });
}
export function changeNodes(
  changes: NodeChange[],
  context: AnnotationEditContext,
) {
  const {
    interactive,
    current,
    history,
    drawing,
    anchors,
    nodes,
    setMeasured,
    setSelected,
  } = context;
  setMeasured(
    applyNodeChanges(
      changes.filter((change) => change.type === 'dimensions'),
      nodes,
    ),
  );
  if (!interactive) return;
  setSelected((previous) => updateSelection(previous, changes));
  if (
    !changes.some(
      (change) =>
        (change.type === 'position' && change.position) ||
        (change.type === 'dimensions' && change.resizing !== undefined),
    )
  )
    return;
  const updated = applyGeometryChanges(drawing, changes);
  const next = current();
  history.change({
    ...next,
    shapes: updated.shapes.map((item) => {
      const original = next.shapes.find(
        (candidate) => candidate.id === item.id,
      )!;
      const anchor =
        original.association && anchors[original.association.nodeId];
      return {
        ...original,
        ...item,
        association:
          anchor && original.association
            ? {
                ...original.association,
                offset: {
                  x: item.x - center(anchor).x,
                  y: item.y - center(anchor).y,
                },
              }
            : original.association,
      };
    }),
  });
}
