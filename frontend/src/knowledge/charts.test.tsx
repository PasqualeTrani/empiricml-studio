import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LegacyChartView as ChartView } from './LegacyChartView';
import { ChartBuilder } from './ChartBuilder';
import { EMPTY_CHART, type ChartAsset } from './chartTypes';
import { api, post } from '../api';
import { applyGeometryChanges } from './diagramFlow';
import { removeElements, snapEndpoint } from './geometry';
import { useDiagramHistory } from './useDiagramHistory';
import type { Definition } from './types';

vi.mock('../api', () => ({ api: vi.fn(), post: vi.fn() }));
const asset: ChartAsset = {
  id: 'asset',
  chart: { ...EMPTY_CHART, title: 'Measurement', x: 'x', y: ['y'] },
  definition: {
    version: 2,
    nodes: [
      {
        id: 'extract',
        operation: 'extract',
        label: 'Source',
        position: { x: 0, y: 0 },
        parameters: { datasetId: 'dataset' },
      },
    ],
    edges: [],
    output: 'extract',
  },
  inputVersions: { dataset: 'version-one' },
  generatedAt: '2026-10-29T10:00:00Z',
  snapshot: {
    missing: 1,
    series: [
      {
        name: 'y',
        points: [
          { x: 1, y: 2 },
          { x: 2, y: null },
          { x: 3, y: 4 },
        ],
      },
    ],
  },
};
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('keeps line gaps and exposes keyboard values', () => {
  const { container } = render(<ChartView asset={asset} />);
  expect(
    container
      .querySelector('path[stroke="#EBD4CB"]')
      ?.getAttribute('d')
      ?.match(/M/g),
  ).toHaveLength(2);
  expect(screen.getByText(/Valori mancanti o non finiti: 1/)).toBeTruthy();
  fireEvent.focus(screen.getByRole('img'));
  expect(container.querySelector('output')?.textContent).toBe('y: 1 → 2');
  fireEvent.keyDown(screen.getByRole('img'), { key: 'ArrowRight' });
  expect(container.querySelector('output')?.textContent).toBe('y: 3 → 4');
});

it('paginates at 50 rows and preserves column order', () => {
  render(
    <ChartView
      asset={{
        ...asset,
        chart: { ...asset.chart, kind: 'table' },
        snapshot: {
          missing: 0,
          columns: ['y', 'x'],
          rows: Array.from({ length: 101 }, (_, x) => ({ x, y: x + 1000 })),
        },
      }}
    />,
  );
  expect(screen.getAllByRole('row')).toHaveLength(51);
  expect(
    screen.getAllByRole('columnheader').map((item) => item.textContent),
  ).toEqual(['y', 'x']);
  fireEvent.click(screen.getByRole('button', { name: 'Successiva' }));
  expect(screen.getByText('1050')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Successiva' }));
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(screen.getByText('1100')).toBeTruthy();
});

it.each(['trend', 'bar', 'scatter', 'histogram', 'table'] as const)(
  'shows an empty state for %s',
  (kind) => {
    render(
      <ChartView
        asset={{
          ...asset,
          chart: { ...asset.chart, kind },
          snapshot: { missing: 0 },
        }}
      />,
    );
    expect(screen.getByText('Nessun valore rappresentabile.')).toBeTruthy();
  },
);

it('moves, resizes, attaches and deletes charts with grouped undo', () => {
  const initial: Definition = {
    version: 2,
    shapes: [
      {
        id: 'chart',
        kind: 'chart',
        snapshotId: 'asset',
        x: 10,
        y: 20,
        width: 560,
        height: 420,
        text: 'Chart',
        color: '#EBD4CB',
        orientation: 0,
      },
    ],
    connections: [
      {
        id: 'edge',
        kind: 'arrow',
        start: { shapeId: 'chart', port: 'right' },
        end: { x: 900, y: 900 },
        control: { x: 700, y: 600 },
        color: '#EBD4CB',
      },
    ],
  };
  const { result } = renderHook(() => useDiagramHistory(initial, vi.fn()));
  act(() => {
    result.current.begin();
    result.current.change(
      applyGeometryChanges(result.current.current(), [
        { type: 'position', id: 'chart', position: { x: 100, y: 200 } },
        {
          type: 'dimensions',
          id: 'chart',
          dimensions: { width: 600, height: 450 },
          resizing: true,
        },
      ]),
    );
    result.current.end();
  });
  expect(result.current.value.shapes[0]).toMatchObject({
    x: 100,
    y: 200,
    width: 600,
    height: 450,
    snapshotId: 'asset',
  });
  expect(
    snapEndpoint({ x: 700, y: 425 }, result.current.value.shapes, 10),
  ).toEqual({ shapeId: 'chart', port: 'right' });
  act(() =>
    result.current.change(
      removeElements(result.current.current(), new Set(['chart'])),
    ),
  );
  expect(result.current.value.connections[0].start).toEqual({ x: 700, y: 425 });
  act(() => result.current.undo());
  expect(result.current.value.shapes).toHaveLength(1);
  act(() => result.current.undo());
  expect(result.current.value).toEqual(initial);
  act(() => result.current.redo());
  expect(result.current.value.shapes[0].width).toBe(600);
});

function mockBuilder(run: Promise<unknown>) {
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/diagrams/notebook/charts/asset')
      return structuredClone(asset) as never;
    if (path === '/etl-catalog' || path === '/projects/project/datasets')
      return [] as never;
    if (path === '/diagrams/notebook/schemas')
      return {
        id: 'schema-job',
        status: 'completed',
        result: {
          nodes: {
            extract: {
              inputs: [],
              output: [
                { name: 'x', type: 'Int64' },
                { name: 'y', type: 'Int64' },
              ],
            },
          },
        },
      } as never;
    if (path === '/diagrams/notebook/charts') return (await run) as never;
    throw new Error(`Unexpected request ${path}`);
  });
}

it('ignores late completion after closing and never inserts implicitly', async () => {
  vi.useFakeTimers();
  let resolve!: (value: unknown) => void;
  mockBuilder(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const confirm = vi.fn(),
    close = vi.fn();
  const view = render(
    <ChartBuilder
      notebookId="notebook"
      projectId="project"
      snapshotId="asset"
      onClose={close}
      onConfirm={confirm}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Rigenera' }));
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(close).toHaveBeenCalledTimes(1);
  view.unmount();
  await act(async () => {
    resolve({ id: 'run', status: 'completed', result: { snapshotId: 'late' } });
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(confirm).not.toHaveBeenCalled();
  expect(api).not.toHaveBeenCalledWith(
    '/diagrams/notebook/charts/late',
    expect.anything(),
  );
});

it('requires a new preview after edits and preserves the original on failure', async () => {
  vi.useFakeTimers();
  mockBuilder(
    Promise.resolve({
      id: 'run',
      status: 'failed',
      error: 'Source unavailable',
      result: null,
    }),
  );
  const confirm = vi.fn();
  render(
    <ChartBuilder
      notebookId="notebook"
      projectId="project"
      snapshotId="asset"
      onClose={vi.fn()}
      onConfirm={confirm}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  fireEvent.change(screen.getByLabelText('Titolo'), {
    target: { value: 'Changed' },
  });
  expect(
    screen
      .getByRole('button', { name: 'Inserisci nel Notebook' })
      .hasAttribute('disabled'),
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Rigenera' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(screen.getByRole('alert').textContent).toContain('Source unavailable');
  expect(confirm).not.toHaveBeenCalled();
  expect(asset.chart.title).toBe('Measurement');
});

it('preserves external preparation annotations across tabs without submitting new schemas', async () => {
  vi.useFakeTimers();
  mockBuilder(Promise.resolve({}));
  render(
    <ChartBuilder
      notebookId="notebook"
      projectId="project"
      snapshotId="asset"
      onClose={vi.fn()}
      onConfirm={vi.fn()}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  fireEvent.click(screen.getByRole('tab', { name: 'Prepara i dati' }));
  expect(
    screen.queryByRole('switch', { name: 'Disposizione verticale' }),
  ).toBeNull();
  const count = vi.mocked(api).mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Annotazioni' }));
  fireEvent.click(screen.getByRole('button', { name: 'Rettangolo con testo' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Configura il grafico' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Prepara i dati' }));
  expect(
    screen
      .getByRole('region', { name: 'Menu elemento' })
      .closest('.etl-diagram'),
  ).toBeNull();
  expect(document.querySelector('.etl-diagram .knowledge-shape')).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
  expect(vi.mocked(api).mock.calls).toHaveLength(count);
});

it('keeps a Notebook preview attached to its requested node after selecting another flow', async () => {
  vi.useFakeTimers();
  mockBuilder(Promise.resolve({}));
  const request = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path === '/diagrams/notebook/charts/asset')
      return {
        ...asset,
        definition: {
          ...asset.definition,
          output: null,
          nodes: [
            ...asset.definition.nodes,
            { ...asset.definition.nodes[0], id: 'other', label: 'Other flow' },
          ],
        },
      } as never;
    return request(path, options);
  });
  vi.mocked(post).mockResolvedValue({
    id: 'preview',
    status: 'completed',
    result: {
      rows: [{ x: 1 }],
      columns: [{ name: 'x', type: 'Int64' }],
      disconnected: ['other'],
    },
  });
  render(
    <ChartBuilder
      notebookId="notebook"
      projectId="project"
      snapshotId="asset"
      onClose={vi.fn()}
      onConfirm={vi.fn()}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  fireEvent.click(screen.getByRole('tab', { name: 'Prepara i dati' }));
  // The builder is a portal; target only its ETL cards.
  const cards = document.querySelectorAll('.etl-diagram-node');
  fireEvent.focus(cards[0]);
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Anteprima nodo' })),
  );
  expect(
    screen.getByRole('heading', { name: 'Anteprima dati (Source)' }),
  ).toBeTruthy();
  fireEvent.focus(cards[1]);
  expect(
    screen.getByRole('heading', { name: 'Anteprima dati (Source)' }),
  ).toBeTruthy();
  expect(screen.getByText(/Anteprima obsoleta/)).toBeTruthy();
});

it('requires a loaded PNG and confirms the identical preview resource', async () => {
  vi.useFakeTimers();
  mockBuilder(Promise.resolve({}));
  const implementation = vi.mocked(api).getMockImplementation()!;
  const png = {
    ...asset,
    formatVersion: 2,
    snapshot: { type: 'png' as const, missing: 0, observations: 1000000 },
  };
  vi.mocked(api).mockImplementation((path, options) =>
    path === '/diagrams/notebook/charts/asset'
      ? (Promise.resolve(png) as never)
      : implementation(path, options),
  );
  const confirm = vi.fn();
  render(
    <ChartBuilder
      notebookId="notebook"
      projectId="project"
      snapshotId="asset"
      onClose={vi.fn()}
      onConfirm={confirm}
    />,
  );
  await act(() => vi.advanceTimersByTimeAsync(350));
  const insert = screen.getByRole('button', { name: 'Inserisci nel Notebook' });
  expect(insert.hasAttribute('disabled')).toBe(true);
  const image = screen.getByRole('img');
  fireEvent.load(image);
  expect(insert.hasAttribute('disabled')).toBe(false);
  fireEvent.click(insert);
  expect(confirm).toHaveBeenCalledWith(png);
  fireEvent.error(image);
  expect(insert.hasAttribute('disabled')).toBe(true);
  expect(screen.getByRole('alert').textContent).toContain(
    'Impossibile caricare',
  );
});
