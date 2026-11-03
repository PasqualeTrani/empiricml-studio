import { useEtlDiagram } from './useEtlDiagram';
import { changeEtlNodes } from './etlFlowChanges';
import { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EtlWorkspace } from './EtlWorkspace';
import type { EtlDefinition, EtlNode, EtlOperation, EtlSchemas } from './types';

const source = (id: string): EtlNode => ({
  id,
  operation: 'extract',
  label: id,
  parameters: {},
  position: { x: 13, y: 17 },
});
const empty: EtlDefinition = { version: 2, nodes: [], edges: [], output: null };
const catalog: EtlOperation[] = [
  { operation: 'extract', label: 'Estrai', category: 'source', fields: [] },
  {
    operation: 'sort',
    label: 'Ordina',
    category: 'rows',
    fields: [
      {
        name: 'columns',
        label: 'Colonne',
        type: 'columns',
        default: [],
        options: null,
      },
    ],
  },
  { operation: 'join', label: 'Join', category: 'join', fields: [] },
  { operation: 'union', label: 'Append', category: 'join', fields: [] },
];
function setup(initial = empty, schemas: EtlSchemas['nodes'] = {}) {
  const changed = vi.fn();
  function Harness() {
    const [definition, setDefinition] = useState(initial);
    const [selected, setSelected] = useState(initial.nodes[0]?.id || '');
    return (
      <EtlWorkspace
        definition={definition}
        onChange={(next) => {
          changed(next);
          setDefinition(next);
        }}
        catalog={catalog}
        datasets={[]}
        schemas={schemas}
        selected={selected}
        onSelect={setSelected}
      />
    );
  }
  return { ...render(<Harness />), changed };
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('rejects transformations on an empty canvas for click and drop, without mutating the draft', () => {
  const { changed } = setup();
  click('Aggiungi Ordina');
  expect(screen.getByRole('alert').textContent).toBe(
    'Aggiungi prima un dataset tramite Estrai',
  );
  click('Chiudi');
  fireEvent.drop(screen.getByLabelText('Diagramma ETL'), {
    dataTransfer: { getData: () => 'join' },
  });
  expect(screen.getByRole('alert').textContent).toBe(
    'Aggiungi prima un dataset tramite Estrai',
  );
  expect(changed).not.toHaveBeenCalled();
});

it('opens Extract immediately and discards its proposal with Escape', () => {
  const { container, changed } = setup();
  click('Aggiungi Estrai');
  expect(screen.getByRole('dialog', { name: 'Estrai' })).toBeTruthy();
  expect(container.querySelectorAll('.etl-diagram-node')).toHaveLength(0);
  fireEvent.keyDown(screen.getByLabelText('Etichetta nodo'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(changed).not.toHaveBeenCalled();
});

it('requires a choice despite selection, uses the chosen input schema, and commits node and edge together', () => {
  const initial = { ...empty, nodes: [source('A'), source('B')] };
  const { changed } = setup(initial, {
    B: { inputs: [], output: [{ name: 'only_B', type: 'Int64' }], issue: null },
  });
  click('Aggiungi Ordina');
  expect(screen.getByRole('dialog', { name: 'Scegli dataflow' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Dataflow'), {
    target: { value: 'B' },
  });
  click('Conferma');
  click('Aggiungi colonna');
  fireEvent.click(screen.getByRole('combobox', { name: 'Colonna 1' }));
  fireEvent.click(screen.getByRole('option', { name: 'only_B' }));
  expect(changed).not.toHaveBeenCalled();
  click('Conferma');
  const next = changed.mock.lastCall![0] as EtlDefinition;
  expect(next.nodes.at(-1)).toMatchObject({
    configured: true,
    parameters: { columns: ['only_B'] },
  });
  expect(next.edges).toEqual([
    expect.objectContaining({
      source: 'B',
      target: next.nodes.at(-1)!.id,
      port: 'input',
    }),
  ]);
  expect(next.output).toBeNull();
});

it.each(['Join', 'Append'])(
  'orders distinct inputs for %s and cancels either dialog without insertion',
  (label) => {
    const { changed } = setup({ ...empty, nodes: [source('A'), source('B')] });
    click(`Aggiungi ${label}`);
    click('Inverti ingressi');
    click('Conferma');
    click('Annulla');
    expect(changed).not.toHaveBeenCalled();
    click(`Aggiungi ${label}`);
    click('Inverti ingressi');
    click('Conferma');
    click('Conferma');
    const next = changed.mock.lastCall![0] as EtlDefinition;
    expect(next.edges.map((edge) => edge.source)).toEqual(['B', 'A']);
    expect(next.edges.map((edge) => edge.port)).toEqual(
      label === 'Join' ? ['left', 'right'] : ['input', 'input'],
    );
    expect(next.output).toBe(next.nodes.at(-1)!.id);
    expect(screen.getByText('B - A')).toBeTruthy();
  },
);

it('warns when merging fewer than two flows', () => {
  const { changed } = setup({ ...empty, nodes: [source('A')], output: 'A' });
  click('Aggiungi Append');
  expect(screen.getByRole('alert').textContent).toContain(
    'due dataflow distinti',
  );
  expect(changed).not.toHaveBeenCalled();
});

it('uses horizontal layout, supports keyboard reorder, and reconnects deletion', () => {
  const first = { ...source('first'), operation: 'sort' };
  const last = { ...source('last'), operation: 'sort' };
  const initial: EtlDefinition = {
    ...empty,
    nodes: [source('A'), first, last],
    output: 'last',
    edges: [
      { id: 'e1', source: 'A', target: 'first', port: 'input' },
      { id: 'e2', source: 'first', target: 'last', port: 'input' },
    ],
  };
  const { container, changed } = setup(initial);
  expect(
    screen.queryByRole('switch', { name: 'Disposizione verticale' }),
  ).toBeNull();
  expect(screen.queryByText(/Unisci i dataflow prima/)).toBeNull();
  expect(changed).not.toHaveBeenCalled();
  const card = container.querySelector('[data-id="last"] .etl-diagram-node')!;
  fireEvent.focus(card);
  fireEvent.keyDown(card, { key: 'ArrowUp', altKey: true });
  expect(changed.mock.lastCall![0].edges).toEqual([
    { id: 'e1', source: 'last', target: 'first', port: 'input' },
    { id: 'e2', source: 'A', target: 'last', port: 'input' },
  ]);
  fireEvent.keyDown(card, { key: 'Delete' });
  expect(changed.mock.lastCall![0].edges).toEqual([
    { id: 'e1', source: 'A', target: 'first', port: 'input' },
  ]);
});

it('confirms source cascades with readable names and preserves independent sources', () => {
  const initial: EtlDefinition = {
    ...empty,
    nodes: [source('A'), source('B'), { ...source('next'), operation: 'sort' }],
    edges: [{ id: 'e', source: 'A', target: 'next', port: 'input' }],
  };
  const { container, changed } = setup(initial);
  const card = container.querySelector('[data-id="A"] .etl-diagram-node')!;
  fireEvent.focus(card);
  fireEvent.keyDown(card, { key: 'Delete' });
  const dialog = screen.getByRole('dialog', {
    name: 'Elimina nodi dipendenti',
  });
  expect(
    within(dialog)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['A', 'next']);
  click('Annulla');
  expect(changed).not.toHaveBeenCalled();
  fireEvent.keyDown(card, { key: 'Delete' });
  click('Conferma');
  expect(
    changed.mock.lastCall![0].nodes.map((node: EtlNode) => node.id),
  ).toEqual(['B']);
});

it('preserves legacy positions/output and blocks edits, while configured false alone stays editable', () => {
  const legacy = {
    ...empty,
    nodes: [source('A'), { ...source('unconnected'), operation: 'sort' }],
    output: 'A',
  };
  const { container, changed, unmount } = setup(legacy);
  expect(screen.getByRole('status').textContent).toContain(
    'Modalità consultazione',
  );
  expect(
    container.querySelector('[data-id="A"]')?.getAttribute('style'),
  ).toContain('translate(13px,17px)');
  fireEvent.doubleClick(container.querySelector('.etl-diagram-node')!);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(changed).not.toHaveBeenCalled();
  unmount();
  setup({
    ...empty,
    nodes: [{ ...source('A'), configured: false }],
    output: 'A',
  });
  fireEvent.keyDown(
    screen
      .getByText('A', { selector: '.etl-diagram-node-title span' })
      .closest('.etl-diagram-node')!,
    { key: 'Enter' },
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(screen.getByLabelText('Etichetta nodo'), { key: 'Delete' });
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('keeps dragging transient, rejects a drop outside the segment and commits only a valid reorder', () => {
  const definition: EtlDefinition = {
    ...empty,
    nodes: [
      source('A'),
      { ...source('first'), operation: 'sort' },
      { ...source('last'), operation: 'sort' },
      source('B'),
    ],
    edges: [
      { id: 'e1', source: 'A', target: 'first', port: 'input' },
      { id: 'e2', source: 'first', target: 'last', port: 'input' },
    ],
  };
  const onChange = vi.fn();
  const { result } = renderHook(() =>
    useEtlDiagram({
      definition,
      catalog,
      datasets: [],
      selected: 'first',
      onSelect: vi.fn(),
      onChange,
    }),
  );
  const first = result.current.nodes.find((node) => node.id === 'first')!;
  const last = result.current.nodes.find((node) => node.id === 'last')!;
  act(() => result.current.startDrag(first));
  act(() =>
    changeEtlNodes(
      [
        {
          type: 'position',
          id: 'first',
          position: { x: 1000, y: 1000 },
          dragging: true,
        },
      ],
      result.current,
    ),
  );
  expect(onChange).not.toHaveBeenCalled();
  act(() =>
    result.current.finishDrag({ ...first, position: { x: 1000, y: 1000 } }),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(
    result.current.nodes.find((node) => node.id === 'first')!.position,
  ).toEqual(first.position);
  act(() => result.current.startDrag(first));
  act(() => result.current.updateDrag({ ...first, position: last.position }));
  expect(
    result.current.nodes.find((node) => node.id === 'last')!.position,
  ).toEqual(first.position);
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.finishDrag({ ...first, position: last.position }));
  expect(onChange.mock.lastCall![0].edges[0]).toMatchObject({
    source: 'last',
    target: 'first',
  });
  expect(onChange.mock.lastCall![0].nodes).toEqual(definition.nodes);
  act(() => result.current.startDrag(first));
  act(() => result.current.updateDrag({ ...first, position: last.position }));
  act(() => result.current.cancelDrag());
  act(() => result.current.finishDrag({ ...first, position: last.position }));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(
    result.current.nodes.find((node) => node.id === 'first')!.position,
  ).toEqual(first.position);

  expect(
    result.current.edges.every(
      (edge) =>
        edge.selectable === false &&
        edge.deletable === false &&
        edge.focusable === false,
    ),
  ).toBe(true);
  expect(result.current.nodes.find((node) => node.id === 'A')!.draggable).toBe(
    true,
  );
});

it('shows Python issues with readable names and preserves invalid parameters for correction', () => {
  const step = {
    ...source('raw-step-id'),
    label: 'Order rows',
    operation: 'sort',
    parameters: { columns: ['removed'] },
  };
  const definition: EtlDefinition = {
    ...empty,
    nodes: [source('A'), step],
    edges: [{ id: 'e', source: 'A', target: step.id, port: 'input' }],
    output: step.id,
  };
  const { container, changed } = setup(definition, {
    [step.id]: {
      inputs: [],
      output: null,
      issue: 'Node raw-step-id: columns: removed is unavailable',
    },
  });
  fireEvent.doubleClick(
    container.querySelector('[data-id="raw-step-id"] .etl-diagram-node')!,
  );
  expect(screen.getByRole('alert').textContent).toBe(
    'Nodo "Order rows": columns: removed is unavailable',
  );
  expect(
    screen.getByRole('combobox', { name: 'Colonna 1' }).textContent,
  ).toContain('removed');
  click('Conferma');
  expect(changed.mock.lastCall![0].nodes[1].parameters).toEqual(
    step.parameters,
  );
});

it('confirms deletion of a terminal merge and restores both available inputs', () => {
  const definition: EtlDefinition = {
    ...empty,
    nodes: [
      source('A'),
      source('B'),
      { ...source('Append'), operation: 'union' },
    ],
    edges: [
      { id: 'left', source: 'A', target: 'Append', port: 'input' },
      { id: 'right', source: 'B', target: 'Append', port: 'input' },
    ],
    output: 'Append',
  };
  const { container, changed } = setup(definition);
  const card = container.querySelector('[data-id="Append"] .etl-diagram-node')!;
  fireEvent.focus(card);
  fireEvent.keyDown(card, { key: 'Delete' });
  expect(
    screen.getByRole('dialog', { name: 'Elimina nodi dipendenti' }),
  ).toBeTruthy();
  expect(changed).not.toHaveBeenCalled();
  click('Conferma');
  expect(changed.mock.lastCall![0]).toMatchObject({
    nodes: [source('A'), source('B')],
    edges: [],
    output: null,
  });
});
