import type { GraphNode } from './EtlGraphNode';
import { transformSegment } from './guidedDataflows';
import type { EtlDefinition } from './types';

export function dragTarget(
  definition: EtlDefinition,
  node: GraphNode,
  vertical: boolean,
) {
  const segment = transformSegment(definition, node.id);
  const axis = vertical ? 'y' : 'x';
  const lane = vertical ? 'x' : 'y';
  return definition.nodes.find(
    (item) =>
      item.id !== node.id &&
      segment.includes(item.id) &&
      Math.abs(item.position[lane] - node.position[lane]) < 70 &&
      Math.abs(item.position[axis] - node.position[axis]) < 120,
  );
}
