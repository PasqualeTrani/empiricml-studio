import { useState } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CanvasDialog } from '../components/CanvasDialog';
import { ColumnPicker } from './ColumnPicker';
import { ExpressionEditor } from './ExpressionEditor';
import { OperationFields, OrderedColumns } from './OperationFields';
import { EtlWorkspace } from './EtlWorkspace';
import { OPERATION_ICONS } from './OperationIcon';
import type { EtlDefinition, EtlField, EtlOperation } from './types';

const columns = [
  { name: ' x ', type: 'Int64' },
  { name: 'other', type: 'String' },
];

it('searches only while open, handles no matches, and consumes Enter and the first Escape inside a modal', async () => {
  const close = vi.fn();
  const confirm = vi.fn();
  const change = vi.fn();
  render(
    <CanvasDialog title="Configuration" onClose={close} onConfirm={confirm}>
      <ColumnPicker columns={columns} value="" onChange={change} />
      <button type="button">Next field</button>
    </CanvasDialog>,
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Annulla' }),
    ),
  );
  const trigger = screen.getByRole('combobox');
  expect(screen.queryByRole('searchbox')).toBeNull();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const search = screen.getByRole('searchbox');
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: 'missing' } });
  expect(screen.getByRole('status').textContent).toBe(
    'Nessuna colonna trovata.',
  );
  fireEvent.change(search, { target: { value: ' X ' } });
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  fireEvent.keyDown(search, { key: 'Enter' });
  expect(change).toHaveBeenCalledWith(' x ');
  expect(confirm).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'ArrowUp' });
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
  expect(change).toHaveBeenLastCalledWith('other');
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('searchbox'), {
    key: 'Tab',
    shiftKey: true,
  });
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  fireEvent.keyDown(trigger, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
  fireEvent.click(trigger);
  screen.getByRole('button', { name: 'Next field' }).focus();
  await waitFor(() => expect(screen.queryByRole('searchbox')).toBeNull());
});

it('adds, reorders and removes exact ordered column selections with compact accessible controls', () => {
  function Ordered() {
    const [value, setValue] = useState([' x ', 'other']);
    return (
      <OrderedColumns columns={columns} value={value} onChange={setValue} />
    );
  }
  render(<Ordered />);
  fireEvent.click(screen.getByRole('button', { name: 'Sposta su colonna 2' }));
  expect(
    screen.getAllByRole('combobox').map((item) => item.textContent),
  ).toEqual(['other', ' x ']);
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi colonna 1' }));
  expect(screen.getByRole('combobox').textContent).toBe(' x ');
  const add = screen.getByRole('button', { name: 'Aggiungi colonna' });
  expect(add.textContent).toBe('');
  expect(add.title).toBe('Aggiungi colonna');
  fireEvent.click(add);
  expect(screen.getAllByRole('combobox')).toHaveLength(2);
});

it.each([
  ['mapping', 'rinomina', 'Da', 'from'],
  ['aggregations', 'aggregazione', 'Colonna', 'column'],
])(
  'adds and removes %s records while preserving exact source names',
  (type, label, picker, key) => {
    const changed = vi.fn();
    function Records() {
      const [values, setValues] = useState<Record<string, unknown>>({});
      return (
        <OperationFields
          fields={[
            {
              name: 'records',
              label: 'Records',
              type,
              default: [],
              options: null,
            } as EtlField,
          ]}
          values={values}
          schema={{
            inputs: [{ source: 'source', port: 'input', columns }],
            output: [],
            issue: null,
          }}
          onChange={(next) => {
            changed(next);
            setValues(next);
          }}
        />
      );
    }
    render(<Records />);
    fireEvent.click(screen.getByRole('button', { name: `Aggiungi ${label}` }));
    fireEvent.click(screen.getByRole('combobox', { name: picker }));
    fireEvent.click(screen.getByRole('option', { name: 'x' }));
    expect(changed).toHaveBeenLastCalledWith({
      records: [expect.objectContaining({ [key]: ' x ' })],
    });
    fireEvent.click(screen.getByRole('button', { name: `Rimuovi ${label} 1` }));
    expect(changed).toHaveBeenLastCalledWith({ records: [] });
  },
);

it('maps all operations to distinct external SVGs and inserts selected incomplete nodes without opening configuration', () => {
  const operations = [
    'extract',
    'select',
    'drop',
    'rename',
    'cast',
    'filter',
    'calculate',
    'drop_nulls',
    'fill',
    'text',
    'date',
    'sort',
    'slice',
    'unique',
    'join',
    'union',
    'aggregate',
    'pivot',
    'unpivot',
    'explode',
    'window',
  ];
  expect(Object.keys(OPERATION_ICONS).sort()).toEqual([...operations].sort());
  expect(new Set(Object.values(OPERATION_ICONS)).size).toBe(21);
  const catalog: EtlOperation[] = operations.map((operation) => ({
    operation,
    label: operation,
    category: 'columns',
    fields: [],
  }));
  const changed = vi.fn();
  function Workspace() {
    const [definition, setDefinition] = useState<EtlDefinition>({
      version: 2,
      nodes: [],
      edges: [],
      output: null,
    });
    const [selected, setSelected] = useState('');
    return (
      <EtlWorkspace
        definition={definition}
        onChange={(next) => {
          changed(next);
          setDefinition(next);
        }}
        catalog={catalog}
        datasets={[]}
        schemas={{}}
        selected={selected}
        onSelect={setSelected}
      />
    );
  }
  const { container } = render(<Workspace />);
  const toolbar = screen.getByRole('group', { name: 'Catalogo Nodi' });
  expect(within(toolbar).getAllByRole('button')).toHaveLength(21);
  for (const operation of operations) {
    const button = within(toolbar).getByRole('button', {
      name: `Aggiungi ${operation}`,
    });
    expect(button.querySelector('img')?.getAttribute('src')).toContain(
      `/icons/${operation}.svg`,
    );
  }
  fireEvent.click(
    within(toolbar).getByRole('button', { name: 'Aggiungi extract' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    container.querySelector('.react-flow__node.selected .etl-node-incomplete'),
  ).toBeTruthy();
  expect(changed).toHaveBeenLastCalledWith(
    expect.objectContaining({
      nodes: [
        expect.objectContaining({ operation: 'extract', configured: false }),
      ],
    }),
  );
  const saved = changed.mock.lastCall![0];
  expect(saved.nodes[0]).not.toHaveProperty('measured');
  fireEvent.keyDown(container.querySelector('.etl-diagram-node')!, {
    key: 'Enter',
  });
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('uses exact searchable column names inside expressions', () => {
  const change = vi.fn();
  render(
    <ExpressionEditor
      columns={columns}
      value={{ column: ' x ' }}
      onChange={change}
    />,
  );
  fireEvent.click(
    screen.getByRole('combobox', { name: 'Colonna espressione' }),
  );
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'OTHER' },
  });
  fireEvent.click(screen.getByRole('option', { name: 'other' }));
  expect(change).toHaveBeenCalledWith({ column: 'other' });
});
