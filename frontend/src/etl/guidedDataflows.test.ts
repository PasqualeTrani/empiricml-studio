import { supportsGuidedFlows } from './guidedCompatibility';
import { expect, it } from 'vitest';
import {
  availableFlows,
  deleteFlowNode,
  flowNames,
  reorderTransform,
  transformSegment,
  withGuidedOutput,
} from './guidedDataflows';
import { layoutDataflows } from './dataflowLayout';
import type { EtlDefinition, EtlEdge, EtlNode } from './types';

const node = (id: string, operation = 'extract'): EtlNode => ({
  id,
  operation,
  label: id.toUpperCase(),
  parameters: {},
  position: { x: 7, y: 9 },
});
const edge = (
  source: string,
  target: string,
  port: EtlEdge['port'] = 'input',
): EtlEdge => ({ id: `${source}-${target}`, source, target, port });
function graph(): EtlDefinition {
  return {
    version: 2,
    nodes: [
      node('a'),
      node('b'),
      node('c'),
      node('x', 'select'),
      node('y', 'drop'),
      node('j', 'join'),
      node('z', 'sort'),
    ],
    edges: [
      edge('a', 'x'),
      edge('x', 'y'),
      edge('y', 'j', 'left'),
      edge('b', 'j', 'right'),
      edge('j', 'z'),
    ],
    output: null,
  };
}

it('derives available names from ordered source ancestry, disambiguates duplicates and updates renames', () => {
  const definition = graph();
  expect(supportsGuidedFlows(definition)).toBe(true);
  expect(availableFlows(definition)).toEqual([
    { id: 'c', name: 'C' },
    { id: 'z', name: 'A - B' },
  ]);
  definition.nodes[0].label = 'Renamed';
  expect(flowNames(definition).z).toBe('Renamed - B');
  definition.nodes.push(node('u', 'union'));
  definition.edges.push(edge('z', 'u'), edge('c', 'u'));
  expect(availableFlows(definition)).toEqual([
    { id: 'u', name: 'Renamed - B - C' },
  ]);
  expect(withGuidedOutput(definition).output).toBe('u');
  const repeated = {
    ...definition,
    nodes: [node('a'), { ...node('b'), label: 'A' }],
    edges: [],
  };
  expect(availableFlows(repeated).map((flow) => flow.name)).toEqual([
    'A (1)',
    'A (2)',
  ]);
  expect(withGuidedOutput(repeated).output).toBeNull();
});

it('keeps unconfigured nodes editable while rejecting branching, missing inputs, cycles and multi-input Append', () => {
  const definition = graph();
  definition.nodes[3].configured = false;
  expect(supportsGuidedFlows(definition)).toBe(true);
  expect(
    supportsGuidedFlows({ ...definition, edges: definition.edges.slice(1) }),
  ).toBe(false);
  expect(
    supportsGuidedFlows({
      ...definition,
      edges: [...definition.edges, edge('a', 'z')],
    }),
  ).toBe(false);
  expect(
    supportsGuidedFlows({
      ...definition,
      edges: [...definition.edges, edge('missing', 'x')],
    }),
  ).toBe(false);
  expect(
    supportsGuidedFlows({
      ...definition,
      nodes: [node('x', 'sort'), node('y', 'sort')],
      edges: [edge('x', 'y'), edge('y', 'x')],
    }),
  ).toBe(false);
  const union = {
    ...definition,
    nodes: [node('a'), node('b'), node('c'), node('u', 'union')],
    edges: [edge('a', 'u'), edge('b', 'u'), edge('c', 'u')],
  };
  expect(supportsGuidedFlows(union)).toBe(false);
});

it('reorders only transformations in the same segment and preserves IDs, parameters and merge ports', () => {
  const definition = graph();
  const before = structuredClone(definition);
  expect(transformSegment(definition, 'x')).toEqual(['x', 'y']);
  const moved = reorderTransform(definition, 'x', 'y');
  expect(transformSegment(moved, 'x')).toEqual(['y', 'x']);
  expect(moved.nodes).toEqual(definition.nodes);
  expect(moved.edges.map((item) => item.id)).toEqual(
    definition.edges.map((item) => item.id),
  );
  expect(
    moved.edges.find((item) => item.target === 'j' && item.port === 'left')
      ?.source,
  ).toBe('x');
  expect(reorderTransform(definition, 'x', 'z')).toBe(definition);
  expect(reorderTransform(definition, 'a', 'x')).toBe(definition);
  expect(definition).toEqual(before);
});

it('reconnects a deleted transform to its successor without changing the merge input port', () => {
  const result = deleteFlowNode(graph(), 'y');
  expect(result.edges).toContainEqual({
    id: 'y-j',
    source: 'x',
    target: 'j',
    port: 'left',
  });
  expect(result.output).toBeNull();
  expect(supportsGuidedFlows(result)).toBe(true);
});

it.each(['a', 'j'])(
  'removes dependent merges and descendants of %s while retaining other branches',
  (id) => {
    const result = deleteFlowNode(graph(), id);
    expect(result.nodes.map((item) => item.id)).toEqual(
      id === 'a' ? ['b', 'c'] : ['a', 'b', 'c', 'x', 'y'],
    );
    expect(supportsGuidedFlows(result)).toBe(true);
    expect(result.output).toBeNull();
  },
);

it.each([false, true])(
  'lays parallel branches and centered merges out with measured dimensions (vertical=%s)',
  (vertical) => {
    const definition = graph();
    const before = structuredClone(definition);
    const layout = layoutDataflows(definition, vertical, {
      x: { width: 200, height: 200 },
    });
    const axis = vertical ? 'y' : 'x';
    const lane = vertical ? 'x' : 'y';
    const position = (id: string) =>
      layout.nodes.find((item) => item.id === id)!.position;
    expect(position('j')[axis]).toBeGreaterThan(position('y')[axis] + 200);
    expect(position('j')[axis]).toBeGreaterThan(position('b')[axis] + 200);
    expect(position('j')[lane]).toBe(
      (position('a')[lane] + position('b')[lane]) / 2,
    );
    expect(position('c')[lane]).not.toBe(position('j')[lane]);
    expect(position('z')[lane]).toBe(position('j')[lane]);
    expect(definition).toEqual(before);
  },
);

it('keeps source lanes stable when an independent flow gains a transformation', () => {
  const definition: EtlDefinition = {
    version: 2,
    nodes: [node('a'), node('b')],
    edges: [],
    output: null,
  };
  const before = layoutDataflows(definition, false);
  const after = layoutDataflows(
    {
      ...definition,
      nodes: [...definition.nodes, node('x', 'sort')],
      edges: [edge('a', 'x')],
    },
    false,
  );
  expect(after.nodes.slice(0, 2).map((item) => item.position)).toEqual(
    before.nodes.map((item) => item.position),
  );
});
