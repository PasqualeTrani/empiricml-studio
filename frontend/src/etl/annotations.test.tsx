import { useState } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EtlWorkspace } from './EtlWorkspace';
import {
  center,
  detachMissingNodes,
  nodeAnchors,
  projectAnnotations,
  type EtlAnnotations,
} from './annotationGeometry';
import { moveFlow } from './flowPositioning';
import { endpointPosition } from '../knowledge/geometry';
import { layoutDataflows } from './dataflowLayout';
import type { EtlDefinition } from './types';

const graph: EtlDefinition = {
  version: 2,
  output: 'b',
  nodes: ['a', 'b'].map((id, index) => ({
    id,
    operation: index ? 'sort' : 'extract',
    label: id,
    parameters: {},
    position: { x: index * 260, y: 0 },
  })),
  edges: [{ id: 'edge', source: 'a', target: 'b', port: 'input' }],
};
const annotations: EtlAnnotations = {
  shapes: [
    {
      id: 'note',
      kind: 'rectangle',
      x: 200,
      y: 300,
      width: 100,
      height: 80,
      text: 'Note',
      color: '#EBD4CB',
      orientation: 0,
      association: { nodeId: 'b', offset: { x: 20, y: 30 } },
    },
  ],
  connections: [
    {
      id: 'line',
      kind: 'curved-arrow',
      start: { kind: 'node', id: 'a', port: 'right' },
      end: { kind: 'shape', id: 'note', port: 'left' },
      control: { x: 0, y: -80 },
      color: '#EBD4CB',
    },
  ],
};
it('follows layout and temporary positions without rotating text', () => {
  const anchors = nodeAnchors(layoutDataflows(graph), {
    b: { x: 800, y: 200 },
  });
  const projected = projectAnnotations(annotations, anchors);
  expect(projected.shapes[0]).toMatchObject({
    x: center(anchors.b).x + 20,
    y: center(anchors.b).y + 30,
    orientation: 0,
  });
  const before = projectAnnotations(annotations, nodeAnchors(graph));
  expect(
    projected.connections[0].control.y - before.connections[0].control.y,
  ).toBe(100);
  expect(annotations.shapes[0].x).toBe(200);
});
it('detaches deleted nodes at their last geometry, including when applying old history', () => {
  const previous = nodeAnchors(graph);
  const visible = projectAnnotations(annotations, previous);
  const detached = detachMissingNodes(annotations, {}, previous);
  expect(detached.shapes[0]).toMatchObject({
    x: visible.shapes[0].x,
    y: visible.shapes[0].y,
    association: null,
  });
  expect(detached.connections[0].start).toEqual({
    x: previous.a.x + 64,
    y: previous.a.y + 32,
  });
  expect(detachMissingNodes(detached, {}, previous)).toEqual(detached);
});
it('opens unchanged, associates new shapes, keeps graph selection and supports annotation undo and deletion', async () => {
  const changed = vi.fn();
  function Workspace() {
    const [definition, setDefinition] = useState<EtlDefinition>({
      ...graph,
      output: 'a',
    });
    const [selected, setSelected] = useState('b');
    return (
      <>
        <output aria-label="Selection">{selected}</output>
        <EtlWorkspace
          definition={definition}
          onChange={(next) => {
            changed(next);
            setDefinition(next);
          }}
          catalog={[]}
          datasets={[]}
          schemas={{}}
          selected={selected}
          onSelect={setSelected}
        />
      </>
    );
  }
  const { container } = render(<Workspace />);
  expect(changed).not.toHaveBeenCalled();
  const catalogSlot = screen
    .getByRole('group', { name: 'Catalogo Nodi' })
    .closest('.etl-catalog-slot');
  expect(catalogSlot).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Annotazioni' }));
  const tools = container.querySelector('.etl-annotation-tools')!;
  expect(tools.parentElement).toBe(catalogSlot);
  for (const name of ['Annulla', 'Ripeti', 'Elimina annotazioni'])
    expect(
      within(tools as HTMLElement).queryByRole('button', { name }),
    ).toBeNull();
  const canvas = screen.getByLabelText('Diagramma ETL');
  fireEvent.contextMenu(
    container.querySelector('[data-id="b"] .etl-diagram-node')!,
  );
  expect(
    screen.queryByRole('menu', { name: 'Azioni elemento ETL' }),
  ).toBeNull();
  fireEvent.doubleClick(
    container.querySelector('[data-id="b"] .etl-diagram-node')!,
  );
  expect(screen.queryByRole('dialog')).toBeNull();

  expect(
    screen
      .getByRole('complementary', { name: 'Elementi annotazione ETL' })
      .closest('.etl-diagram'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Rettangolo con testo' }));
  await waitFor(() => expect(changed).toHaveBeenCalled());
  expect(changed.mock.lastCall![0].output).toBe('a');
  expect(
    changed.mock.lastCall![0].annotations.shapes[0].association.nodeId,
  ).toBe('b');
  expect(screen.getByLabelText('Selection').textContent).toBe('b');
  fireEvent.click(screen.getByRole('button', { name: 'Mano' }));
  fireEvent.click(container.querySelector('.react-flow__pane')!);
  fireEvent.click(screen.getByRole('button', { name: 'Seleziona' }));
  expect(
    (screen.getByLabelText('Associazione al nodo') as HTMLSelectElement).value,
  ).toBe('b');
  expect(screen.getByLabelText('Selection').textContent).toBe('b');

  fireEvent.change(screen.getByLabelText('Associazione al nodo'), {
    target: { value: '' },
  });
  expect(
    changed.mock.lastCall![0].annotations.shapes[0].association,
  ).toBeNull();
  fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
  expect(
    changed.mock.lastCall![0].annotations.shapes[0].association.nodeId,
  ).toBe('b');
  fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true, shiftKey: true });
  expect(
    changed.mock.lastCall![0].annotations.shapes[0].association,
  ).toBeNull();
  fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
  fireEvent.keyDown(canvas, { key: 'Delete' });
  expect(changed.mock.lastCall![0].annotations.shapes).toHaveLength(0);
  fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
  expect(changed.mock.lastCall![0].annotations.shapes).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Annotazioni' }));
  expect(container.querySelector('.knowledge-shape')).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Menu elemento' })).toBeNull();
  fireEvent.click(container.querySelector('.react-flow__pane')!);
  expect(screen.getByLabelText('Selection').textContent).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Annotazioni' }));
  fireEvent.click(screen.getByRole('button', { name: 'Testo semplice' }));
  fireEvent.click(screen.getByRole('button', { name: 'Parentesi graffa' }));
  expect(screen.getByLabelText('Selection').textContent).toBe('');
  expect(
    changed.mock
      .lastCall![0].annotations.shapes.slice(-2)
      .every((shape: { association: unknown }) => shape.association === null),
  ).toBe(true);
  fireEvent.focus(container.querySelector('[data-id="a"] .etl-diagram-node')!);
  fireEvent.keyDown(container.querySelectorAll('.knowledge-shape')[2], {
    key: 'ArrowRight',
    altKey: true,
  });
  expect(changed.mock.lastCall![0].layout).toBeUndefined();
});

it('moves attached annotations and decorative endpoints while leaving free annotations fixed', () => {
  const drawing = {
    ...annotations,
    shapes: [
      ...annotations.shapes,
      { ...annotations.shapes[0], id: 'free', association: null },
    ],
  };
  const before = projectAnnotations(
    drawing,
    nodeAnchors(layoutDataflows(graph)),
  );
  const moved = moveFlow(graph, layoutDataflows(graph), 'a', {
    x: 123,
    y: -45,
  });
  const after = projectAnnotations(
    drawing,
    nodeAnchors(layoutDataflows(moved)),
  );
  expect(after.shapes[0].x - before.shapes[0].x).toBe(123);
  expect(after.shapes[0].y - before.shapes[0].y).toBe(-45);
  expect(after.shapes[1]).toEqual(before.shapes[1]);
  for (const part of ['start', 'end'] as const) {
    const a = endpointPosition(before.connections[0][part], before.shapes);
    const b = endpointPosition(after.connections[0][part], after.shapes);
    expect(b).toEqual({ x: a.x + 123, y: a.y - 45 });
  }
  expect(after.connections[0].control).toEqual({
    x: before.connections[0].control.x + 123,
    y: before.connections[0].control.y - 45,
  });
});
