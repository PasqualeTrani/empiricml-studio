import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModelParameters } from './ModelSettings';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import {
  catalog,
  openEditor,
  add,
  confirm,
  editModel,
  choose,
  mode,
} from './canvasTestUtils';
vi.setConfig({ testTimeout: 15000 });
afterEach(() => vi.unstubAllGlobals());

it('starts with four empty slots and no saved draft or training controls', async () => {
  const { calls } = await openEditor();
  expect(screen.getAllByRole('tab')).toHaveLength(4);
  for (const kind of [
    'Preprocessing',
    'Features',
    'Algoritmo',
    'Trasformazione Target',
  ]) {
    expect(
      screen.getByRole('button', { name: `Aggiungi ${kind}` }),
    ).toBeTruthy();
  }
  expect(
    screen.getByRole('dialog', { name: 'Editor esperimento' }),
  ).toBeTruthy();
  expect(
    screen.queryByText(/Salva bozza|Early stopping|Soglia di classificazione/),
  ).toBeNull();
  expect(calls.some((c) => c.path.endsWith('/pipelines'))).toBe(false);
  expect(
    screen.getByRole('button', { name: 'Lancia Esperimento' }),
  ).toHaveProperty('disabled', true);
});

it('confirms and cancels algorithm parameters, preserving them across baseline mode', async () => {
  await openEditor();
  add('Algoritmo', 'XGBoost');
  choose('n_estimators', '42');
  confirm();
  editModel();
  choose('n_estimators', '99');
  fireEvent.keyDown(window, { key: 'Escape' });
  editModel();
  expect(screen.getByLabelText('n_estimators')).toHaveProperty('value', '42');
  confirm();
  mode('Esperimento Baseline');
  expect(screen.queryByRole('button', { name: 'Aggiungi XGBoost' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Aggiungi Algoritmo' }),
  ).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Aggiungi Preprocessing' }),
  ).toBeTruthy();
  mode('Esperimento Singolo');
  editModel();
  expect(screen.getByLabelText('n_estimators')).toHaveProperty('value', '42');
});

it('adds transformers only on confirmation and opens existing steps with Enter', async () => {
  await openEditor();
  add('Preprocessing', 'SimpleImputer');
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(screen.queryByRole('button', { name: '1. SimpleImputer' })).toBeNull();
  add('Preprocessing', 'SimpleImputer');
  confirm();
  add('Preprocessing', 'StandardScaler');
  confirm();
  fireEvent.keyDown(screen.getByRole('button', { name: '1. SimpleImputer' }), {
    key: 'Enter',
  });
  expect(screen.getByRole('dialog', { name: 'SimpleImputer' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Rimuovi passaggio' }),
  ).toBeTruthy();
});

it('uses catalog target transforms, replaces the single selection and excludes binary targets', async () => {
  await openEditor();
  add('Trasformazione Target', 'Log1pTarget');
  add('Trasformazione Target', 'SqrtTarget');
  expect(
    screen.queryByText('Log1pTarget', { selector: '.canvas-node strong' }),
  ).toBeNull();
  expect(
    screen.getByText('SqrtTarget', { selector: '.canvas-node strong' }),
  ).toBeTruthy();
});
it('disables target transformation for binary laboratories', async () => {
  await openEditor(undefined, 'binary');
  expect(screen.getByText('Non applicabile ai problemi binari.')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Aggiungi Trasformazione Target' }),
  ).toBeNull();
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
    <ModelParameters
      config={{ ...emptyConfiguration(), modelAlgorithm: 'MLP' }}
      change={change}
      catalog={{
        ...catalog,
        models: {
          MLP: [
            { ...parameter, name: 'hidden_layer_sizes' },
            {
              ...parameter,
              name: 'n_jobs',
              advanced: true,
              editable: false,
              reason: 'Controlled by the application',
            },
          ],
        },
      }}
    />,
  );
  fireEvent.change(screen.getByLabelText('hidden_layer_sizes'), {
    target: { value: '[8,4]' },
  });
  expect(change).toHaveBeenLastCalledWith({
    hyperparameters: { hidden_layer_sizes: [8, 4] },
  });
  expect(screen.getByLabelText('n_jobs')).toHaveProperty('disabled', true);
});

it('preserves incomplete parameter text while closing and reopening advanced details', () => {
  render(
    <ModelParameters
      config={{ ...emptyConfiguration(), modelAlgorithm: 'XGBoost' }}
      change={vi.fn()}
      catalog={{
        ...catalog,
        models: {
          XGBoost: [
            {
              name: 'constraints',
              type: 'JSON',
              required: false,
              advanced: true,
              default: null,
              description: '',
            },
          ],
        },
      }}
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
