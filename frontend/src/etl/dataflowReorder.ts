import { transformSegment } from './guidedDataflows';
import type { EtlDefinition } from './types';
import type { Point } from '../knowledge/types';

export function segmentEdges(definition: EtlDefinition, id: string) {
  const segment = new Set(transformSegment(definition, id));
  return new Set(
    definition.edges
      .filter((edge) => segment.has(edge.source) || segment.has(edge.target))
      .map((edge) => edge.id),
  );
}

export function beginReorder(
  definition: EtlDefinition,
  id: string,
  vertical: boolean,
) {
  const segment = transformSegment(definition, id);
  if (!segment.length) return null;
  return {
    id,
    segment,
    vertical,
    positions: Object.fromEntries(
      definition.nodes.map((node) => [node.id, node.position]),
    ),
  };
}

export type ReorderGesture = NonNullable<ReturnType<typeof beginReorder>>;

export function previewReorder(gesture: ReorderGesture, point: Point) {
  const { id, segment, positions, vertical } = gesture;
  const axis = vertical ? 'y' : 'x';
  const lane = vertical ? 'x' : 'y';
  const slots = segment.map((key) => positions[key]);
  const valid =
    Math.abs(point[lane] - positions[id][lane]) < 100 &&
    point[axis] >= slots[0][axis] - 100 &&
    point[axis] <= slots.at(-1)![axis] + 100;
  let index = 0;
  while (
    index < slots.length - 1 &&
    point[axis] > (slots[index][axis] + slots[index + 1][axis]) / 2
  )
    index++;
  const ordered = segment.filter((key) => key !== id);
  ordered.splice(valid ? index : segment.indexOf(id), 0, id);
  return {
    valid,
    target: segment[index],
    positions: {
      ...positions,
      ...Object.fromEntries(
        ordered.map((key, slot) => [key, key === id ? point : slots[slot]]),
      ),
    },
  };
}
