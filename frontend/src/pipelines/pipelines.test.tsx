import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PipelineCollection } from './PipelineCollection';
import { AlgorithmParameter } from '../components/AlgorithmParameter';
import { catalogItems, type PipelineEditor } from '../components/CanvasCatalog';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { toComposition } from '../hooks/experimentComposition';
import { api } from '../api';
vi.mock('../api', () => ({ api: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('shows exactly eight columns and one row per pipeline with busy presentation', async () => {
  vi.mocked(api).mockResolvedValue([
    {
      id: 'pipeline',
      name: 'Predict',
      description: 'Description',
      datasetName: 'Data',
      configuration: { ...emptyConfiguration(), modelAlgorithm: 'KNN' },
      cron: null,
      operation: { status: 'waiting' },
    },
  ]);
  render(<PipelineCollection projectId="project" />);
  await screen.findByRole('row', { name: 'Predict' });
  expect(
    screen
      .getAllByRole('columnheader')
      .map((el) => el.textContent?.replace(' ↑', '')),
  ).toEqual([
    'Nome',
    'Descrizione',
    'Dataset di Training',
    'Transformers',
    'Features',
    'Algoritmo',
    'Trasformazione Target',
    'Schedulazione',
  ]);
  expect(screen.getByRole('status', { name: 'Caricamento' })).toBeTruthy();
  expect(screen.queryByText('Description')).toBeNull();
  expect(screen.getAllByRole('row')).toHaveLength(2);
});

it('supports keyboard deletion with the existing resource confirmation', async () => {
  vi.mocked(api).mockResolvedValue([
    {
      id: 'pipeline',
      name: 'Predict',
      description: '',
      datasetName: 'Data',
      configuration: { ...emptyConfiguration(), modelAlgorithm: 'KNN' },
      cron: null,
      operation: null,
    },
  ]);
  render(<PipelineCollection projectId="project" />);
  fireEvent.keyDown(await screen.findByRole('row', { name: 'Predict' }), {
    key: 'F10',
    shiftKey: true,
  });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Elimina' }));
  expect(await screen.findByRole('dialog')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: /Elimina definitivamente/ }),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/pipelines/pipeline', {
      method: 'DELETE',
    }),
  );
});

it('only offers fixed values and a single model in the training canvas', () => {
  render(
    <AlgorithmParameter
      fixedOnly
      parameter={{
        name: 'alpha',
        type: 'float',
        default: 1,
        required: false,
        description: '',
      }}
      fixed={{}}
      onChange={() => {}}
    />,
  );
  expect(screen.queryByRole('option', { name: 'Lista di valori' })).toBeNull();
  const editor = {
    singleModel: true,
    config: toComposition({ ...emptyConfiguration(), modelAlgorithm: 'KNN' }),
    catalog: { models: { KNN: [], LinearRegression: [] } },
    available: () => [],
    generated: () => [],
  } as unknown as PipelineEditor;
  const items = catalogItems(editor, 'model');
  expect(items.map((item) => item.name)).toEqual(['KNN', 'LinearRegression']);
  expect(items.every((item) => item.disabled)).toBe(true);
});
