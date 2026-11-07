import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { argumentNames, customParameters } from './customFunction';
import { DataflowPicker } from './DataflowPicker';
import {
  deleteFlowNode,
  isMerge,
  isTransform,
  proposedEdges,
  reorderTransform,
  availableFlows,
  transformSegment,
} from './guidedDataflows';
import { supportsGuidedFlows } from './guidedCompatibility';
import { layoutDataflows } from './dataflowLayout';
import type { EtlDefinition, EtlNode } from './types';

const source = (id: string): EtlNode => ({
  id,
  label: id,
  operation: 'extract',
  parameters: {},
  position: { x: 0, y: 0 },
});
function graph(count: number): EtlDefinition {
  const sources = ['a', 'b', 'c'].slice(0, count).map(source);
  const custom = { ...source('custom'), operation: 'custom_function' };
  const edges = proposedEdges(
    custom,
    sources.map((node) => node.id),
  );
  custom.parameters = customParameters(
    edges,
    sources.map((node) => ({ id: node.id, name: node.label })),
  );
  return { version: 2, nodes: [...sources, custom], edges, output: custom.id };
}

describe('Custom function inputs', () => {
  it('preserves valid names and resolves symbols, keywords and collisions deterministically', () => {
    expect(
      argumentNames([
        'dataflow_1',
        'two words',
        'class',
        '3 files',
        'a-b',
        'a b',
        'a_b_2',
        'pl',
        'caffè',
      ]),
    ).toEqual([
      'dataflow_1',
      'two_words',
      'class_',
      'dataflow_3_files',
      'a_b',
      'a_b_2',
      'a_b_2_2',
      'pl_',
      'caffè',
    ]);
  });
  it('keeps three selected flows ordered without publishing until confirmation', () => {
    let accepted: string[] = [];
    render(
      <DataflowPicker
        flows={['a', 'b', 'c'].map((id) => ({ id, name: id }))}
        operation="custom_function"
        onClose={() => {}}
        onConfirm={(ids) => {
          accepted = ids;
        }}
      />,
    );
    fireEvent.click(screen.getByLabelText('c'));
    fireEvent.click(screen.getByLabelText('b'));
    expect(accepted).toEqual([]);
    fireEvent.click(screen.getByText('Conferma'));
    expect(accepted).toEqual(['a', 'c', 'b']);
  });
  it.each([1, 2, 3])('supports layout and deletion with %i inputs', (count) => {
    const definition = graph(count),
      node = definition.nodes.at(-1)!;
    expect(supportsGuidedFlows(definition)).toBe(true);
    expect(isMerge(node, definition)).toBe(count > 1);
    expect(isTransform(node, definition)).toBe(count === 1);
    expect(transformSegment(definition, node.id)).toEqual(
      count === 1 ? [node.id] : [],
    );
    expect(
      layoutDataflows(definition).nodes.every((item) =>
        Number.isFinite(item.position.x + item.position.y),
      ),
    ).toBe(true);
    expect(deleteFlowNode(definition, node.id).nodes).toEqual(
      definition.nodes.slice(0, -1),
    );
    const names = customParameters(
      definition.edges,
      definition.nodes.map((item) => ({ id: item.id, name: item.label })),
    );
    expect(names.inputs.map((input) => input.edgeId)).toEqual(
      definition.edges.map((edge) => edge.id),
    );
    expect(names.code).toContain('return  # Return a LazyFrame.');
  });
});

it('preserves custom input bindings through reorder and composition with Join and Append', () => {
  const definition = graph(1);
  const custom = definition.nodes.at(-1)!;
  const sort = { ...source('sort'), operation: 'sort' };
  definition.nodes.push(
    sort,
    source('other'),
    { ...source('join'), operation: 'join' },
    source('third'),
    { ...source('append'), operation: 'union' },
    source('independent'),
  );
  definition.edges.push(
    { id: 'custom-sort', source: 'custom', target: 'sort', port: 'input' },
    { id: 'sort-join', source: 'sort', target: 'join', port: 'left' },
    { id: 'other-join', source: 'other', target: 'join', port: 'right' },
    { id: 'join-append', source: 'join', target: 'append', port: 'input' },
    { id: 'third-append', source: 'third', target: 'append', port: 'input' },
  );
  const reordered = reorderTransform(definition, custom.id, sort.id);
  expect(supportsGuidedFlows(reordered)).toBe(true);
  expect(transformSegment(reordered, custom.id)).toEqual(['sort', 'custom']);
  expect(
    reordered.nodes.find((node) => node.id === custom.id)?.parameters,
  ).toEqual(custom.parameters);
  expect(reordered.edges.find((edge) => edge.target === custom.id)?.id).toBe(
    definition.edges[0].id,
  );
  expect(reordered.edges.find((edge) => edge.id === 'sort-join')).toMatchObject(
    { source: 'custom', port: 'left' },
  );
  expect(availableFlows(reordered).map((flow) => flow.id)).toEqual([
    'append',
    'independent',
  ]);
  expect(supportsGuidedFlows(deleteFlowNode(reordered, custom.id))).toBe(true);
});
