import { expect, it } from 'vitest';
import { layoutDataflows } from './dataflowLayout';
import { beginReorder, previewReorder, segmentEdges } from './dataflowReorder';
import { buildEtlEdges } from './etlFlowNodes';
import { schemaDefinition } from './useEtlSchemas';
import type { EtlDefinition } from './types';

export function canvasGraph(): EtlDefinition {
  return {
    version: 2,
    output: 'd',
    nodes: ['a', 'b', 'c', 'd'].map((id, index) => ({
      id,
      operation: index ? 'sort' : 'extract',
      label: id,
      parameters: {},
      position: { x: 0, y: 0 },
    })),
    edges: ['b', 'c', 'd'].map((target, i) => ({
      id: target,
      source: ['a', 'b', 'c'][i],
      target,
      port: 'input',
    })),
  };
}
it.each([false, true])(
  'previews insertion using original midpoints without mutating the graph (%s)',
  (vertical) => {
    const graph = layoutDataflows(canvasGraph(), vertical);
    const snapshot = structuredClone(graph);
    const drag = beginReorder(graph, 'b', vertical)!;
    const point = graph.nodes[2].position;
    const preview = previewReorder(drag, point);
    expect(preview.target).toBe('c');
    expect(preview.positions.c).toEqual(graph.nodes[1].position);
    expect(previewReorder(drag, graph.nodes[1].position).target).toBe('b');
    expect(previewReorder(drag, { x: -500, y: -500 }).valid).toBe(false);
    const reverse = beginReorder(graph, 'c', vertical)!;
    expect(previewReorder(reverse, graph.nodes[1].position).target).toBe('b');
    expect(graph).toEqual(snapshot);
  },
);
it('hides only segment edges, including its boundaries, and never hides source or merge edges on hover', () => {
  const graph = canvasGraph();
  expect(segmentEdges(graph, 'c')).toEqual(new Set(['b', 'c', 'd']));
  expect(segmentEdges(graph, 'a').size).toBe(0);
  graph.nodes[2].operation = 'join';
  expect(segmentEdges(graph, 'c').size).toBe(0);
  expect(segmentEdges(graph, 'b')).toEqual(new Set(['b', 'c']));
  expect(segmentEdges(graph, 'd')).toEqual(new Set(['d']));
});
it('uses straight segment connections and orthogonal merge inputs', () => {
  const graph = canvasGraph();
  graph.nodes[2].operation = 'join';
  const edges = buildEtlEdges({
    definition: graph,
    vertical: false,
    readOnly: false,
  });
  expect(edges.map((edge) => edge.type)).toEqual([
    'straight',
    'step',
    'straight',
  ]);
});
it('ignores annotations in execution signatures', () => {
  const graph = canvasGraph();
  expect(
    schemaDefinition({
      ...graph,
      annotations: { shapes: [], connections: [] },
    }),
  ).toEqual(schemaDefinition(graph));
});
