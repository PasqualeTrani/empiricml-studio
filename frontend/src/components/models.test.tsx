import { addBaseline, removeBaseline } from './canvasTestUtils';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AlgorithmFields } from './ModelSettings';
import { openEditor, add, confirm, editModel, choose } from './canvasTestUtils';
vi.setConfig({ testTimeout: 15000 });
afterEach(() => vi.unstubAllGlobals());

it('starts with an empty canvas and four toolbar categories without saved drafts', async () => {
  const { calls } = await openEditor();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
  const canvas = screen.getByLabelText('Canvas esperimento');
  expect(canvas.querySelectorAll('.react-flow__node')).toHaveLength(0);
  expect(within(canvas).queryByRole('heading')).toBeNull();
  expect(within(canvas).queryByRole('button', { name: /Aggiungi/ })).toBeNull();
  for (const kind of [
    'Preprocessing',
    'Features',
    'Algoritmi',
    'Trasformazioni Target',
  ]) {
    expect(
      within(screen.getByRole('complementary')).getByRole('button', {
        name: kind,
      }),
    ).toBeTruthy();
  }
  expect(
    screen.getByRole('region', { name: 'Editor esperimento' }),
  ).toBeTruthy();
  expect(
    screen.queryByText(/Salva bozza|Early stopping|Soglia di classificazione/),
  ).toBeNull();
  expect(calls.some((c) => c.path.endsWith('/pipelines'))).toBe(false);
  expect(
    screen.getByRole('button', { name: 'Lancia Esperimento' }),
  ).toHaveProperty('disabled', true);
});

it('confirms and cancels algorithm parameters, preserving them alongside a baseline battery', async () => {
  await openEditor();
  add('Algoritmi', 'XGBoost');
  choose('Modalità n_estimators', 'fixed');
  choose('n_estimators', '42');
  confirm();
  editModel();
  choose('n_estimators', '99');
  fireEvent.keyDown(window, { key: 'Escape' });
  editModel();
  expect(screen.getByLabelText('n_estimators')).toHaveProperty('value', '42');
  confirm();
  addBaseline();
  expect(
    within(screen.getByLabelText('Canvas esperimento')).getByRole('button', {
      name: 'Baseline Native',
    }),
  ).toBeTruthy();
  removeBaseline();
  editModel();
  expect(screen.getByLabelText('n_estimators')).toHaveProperty('value', '42');
});

it('adds transformers only on confirmation and opens existing steps with Enter', async () => {
  await openEditor();
  add('Preprocessing', 'SimpleImputer');
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(
    screen.queryByRole('button', { name: '1. Simple Imputer' }),
  ).toBeNull();
  add('Preprocessing', 'SimpleImputer');
  confirm();
  add('Preprocessing', 'StandardScaler');
  confirm();
  fireEvent.keyDown(screen.getByRole('button', { name: '1. Simple Imputer' }), {
    key: 'Enter',
  });
  expect(screen.getByRole('dialog', { name: 'SimpleImputer' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Rimuovi passaggio' }),
  ).toBeTruthy();
});

it('uses catalog target transforms, retains independent selections and excludes binary targets', async () => {
  await openEditor();
  add('Trasformazioni Target', 'Log1pTarget');
  confirm();
  add('Trasformazioni Target', 'SqrtTarget');
  confirm();
  expect(
    within(screen.getByLabelText('Canvas esperimento')).getByRole('button', {
      name: 'log(1+x)',
    }),
  ).toBeTruthy();
  expect(
    within(screen.getByLabelText('Canvas esperimento')).getByRole('button', {
      name: '√x',
    }),
  ).toBeTruthy();
});
it('disables target transformation for binary laboratories', async () => {
  await openEditor(undefined, 'binary');
  expect(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: 'Trasformazioni Target',
    }),
  ).toHaveProperty('disabled', true);
  expect(
    screen
      .getByLabelText('Canvas esperimento')
      .querySelectorAll('.react-flow__node'),
  ).toHaveLength(0);
});

it('renders locked parameters and preserves structured JSON values', () => {
  const change = vi.fn();
  const parameter = {
    type: 'JSON',
    required: false,
    default: null,
    description: '',
  };
  render(
    <AlgorithmFields
      algorithm={{
        id: 'model',
        kind: 'manual',
        modelAlgorithm: 'MLP',
        hyperparameters: { hidden_layer_sizes: [8, 4] },
      }}
      search={{
        parameters: [],
        searchType: 'grid',
        randomSeed: 0,
        primaryMetric: 'RMSE',
      }}
      onChange={change}
      parameters={[
        { ...parameter, name: 'hidden_layer_sizes' },
        {
          ...parameter,
          name: 'n_jobs',
          advanced: true,
          editable: false,
          reason: 'Controlled by the application',
        },
      ]}
    />,
  );
  fireEvent.change(screen.getByLabelText('hidden_layer_sizes'), {
    target: { value: '[16,8]' },
  });
  expect(change.mock.calls.at(-1)?.[0].hyperparameters).toEqual({
    hidden_layer_sizes: [16, 8],
  });
  expect(screen.getByLabelText('n_jobs')).toHaveProperty('disabled', true);
});

it('preserves incomplete parameter text while closing and reopening advanced details', () => {
  render(
    <AlgorithmFields
      algorithm={{
        id: 'model',
        kind: 'manual',
        modelAlgorithm: 'XGBoost',
        hyperparameters: { constraints: null },
      }}
      search={{
        parameters: [],
        searchType: 'grid',
        randomSeed: 0,
        primaryMetric: 'RMSE',
      }}
      onChange={vi.fn()}
      parameters={[
        {
          name: 'constraints',
          type: 'JSON',
          required: false,
          advanced: true,
          default: null,
          description: '',
        },
      ]}
    />,
  );
  const input = screen.getByLabelText('constraints');
  const details = input.closest('details')!;
  details.open = true;
  fireEvent.change(input, { target: { value: '[1,' } });
  details.open = false;
  expect(input).toHaveProperty('value', '[1,');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  details.open = true;
  expect(screen.getByLabelText('constraints')).toBe(input);
});
