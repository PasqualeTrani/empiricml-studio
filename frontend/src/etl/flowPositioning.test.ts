import { expect, it } from 'vitest';
import { layoutDataflows } from './dataflowLayout';
import { moveFlow, preserveFlowOrigins } from './flowPositioning';
import { deleteFlowNode, reorderTransform } from './guidedDataflows';
import { schemaDefinition } from './useEtlSchemas';
import type { EtlDefinition } from './types';

function graph(): EtlDefinition {
  return {
    version: 2,
    nodes: ['a', 'b', 'c', 'join', 'append', 'sort', 'last', 'other'].map(
      (id) => ({
        id,
        label: id,
        parameters: {},
        position: { x: 99, y: 99 },
        operation:
          id === 'join'
            ? 'join'
            : id === 'append'
              ? 'union'
              : ['sort', 'last'].includes(id)
                ? 'sort'
                : 'extract',
      }),
    ),
    edges: [
      ['a', 'join'],
      ['b', 'join'],
      ['join', 'append'],
      ['c', 'append'],
      ['append', 'sort'],
      ['sort', 'last'],
    ].map(([source, target], i) => ({
      id: String(i),
      source,
      target,
      port: i === 0 ? 'left' : i === 1 ? 'right' : 'input',
    })),
    output: null,
  };
}

it.each(['a', 'b', 'join', 'append'])(
  'moves the entire nested component from %s and preserves semantics',
  (id) => {
    const saved = graph();
    const before = layoutDataflows(saved);
    const moved = moveFlow(saved, before, id, { x: 73, y: -51 });
    const after = layoutDataflows(moved);
    before.nodes.forEach((node, index) => {
      expect(after.nodes[index].position).toEqual(
        node.id === 'other'
          ? node.position
          : { x: node.position.x + 73, y: node.position.y - 51 },
      );
    });
    expect(moved.nodes).toEqual(saved.nodes);
    expect(schemaDefinition(moved)).toEqual(schemaDefinition(saved));
    expect(Object.keys(moved.layout!.flowOrigins).sort()).toEqual([
      'a',
      'other',
    ]);
    expect(layoutDataflows(JSON.parse(JSON.stringify(moved)))).toEqual(after);
  },
);

it('keeps origins through reorder, merge and deletion, preserving surviving branches', () => {
  const saved = moveFlow(graph(), layoutDataflows(graph()), 'join', {
    x: 80,
    y: 50,
  });
  const reordered = reorderTransform(saved, 'last', 'sort');
  expect(layoutDataflows(reordered).nodes[0].position).toEqual({
    x: 80,
    y: 50,
  });
  const before = layoutDataflows(saved);
  const deleted = preserveFlowOrigins(before, deleteFlowNode(saved, 'a'));
  const after = layoutDataflows(deleted);
  for (const node of after.nodes)
    expect(node.position).toEqual(
      before.nodes.find((item) => item.id === node.id)!.position,
    );
  expect(deleted.layout!.flowOrigins.a).toBeUndefined();
  const merged = preserveFlowOrigins(before, {
    ...saved,
    nodes: [
      ...saved.nodes,
      {
        id: 'merge',
        operation: 'union',
        label: '',
        parameters: {},
        position: { x: 0, y: 0 },
      },
    ],
    edges: [
      ...saved.edges,
      { id: 'm1', source: 'other', target: 'merge', port: 'input' },
      { id: 'm2', source: 'last', target: 'merge', port: 'input' },
    ],
  });
  expect(Object.keys(merged.layout!.flowOrigins)).toEqual(['other']);
  expect(
    layoutDataflows(merged).nodes.find((node) => node.id === 'other')!.position,
  ).toEqual(before.nodes.find((node) => node.id === 'other')!.position);
});

it('retains surviving origins when deleting an automatically laid out flow with tall labels', () => {
  const saved = graph();
  const geometry = { b: { width: 140, height: 280 } };
  const before = layoutDataflows(saved, geometry);
  const next = preserveFlowOrigins(before, deleteFlowNode(saved, 'a'));
  const after = layoutDataflows(next, geometry);
  for (const node of after.nodes)
    expect(node.position).toEqual(
      before.nodes.find((item) => item.id === node.id)!.position,
    );
  expect(saved.layout).toBeUndefined();
});
