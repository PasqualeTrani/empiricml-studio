import { addBaseline, removeBaseline, editModel } from './canvasTestUtils';
import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { add, choose, confirm, openEditor } from './canvasTestUtils';
import { parseCandidate } from './AlgorithmParameter';

vi.setConfig({ testTimeout: 15000 });

afterEach(() => vi.unstubAllGlobals());

it('adds repeated algorithms independently, retains target alternatives and removes the battery as a group', async () => {
  const { calls, added } = await openEditor();
  add('Features', 'x');
  for (const value of ['2', '4']) {
    add('Algoritmi', 'XGBoost');
    choose('Modalità n_estimators', 'fixed');
    choose('n_estimators', value);
    confirm();
  }
  const algorithms = screen.getByLabelText('Canvas esperimento');
  editModel(1);
  choose('n_estimators', '8');
  confirm();
  addBaseline();
  expect(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: 'Baseline Native',
    }),
  ).toHaveProperty('disabled', true);
  removeBaseline();
  expect(
    within(algorithms).getAllByRole('button', { name: 'XGBoost' }),
  ).toHaveLength(2);
  add('Trasformazioni Target', 'Log1pTarget');
  confirm();
  add('Trasformazioni Target', 'Log1pTarget');
  confirm();
  add('Trasformazioni Target', 'Nessuna trasformazione');
  confirm();
  fireEvent.click(screen.getByRole('button', { name: 'Lancia Esperimento' }));
  await waitFor(() => expect(added).toHaveBeenCalledOnce());
  const body = calls.find((c) => c.path.endsWith('/experiment-batches'))!.body;
  expect(body).toMatchObject({
    targetTransforms: ['Log1pTarget', null],
    algorithms: [
      { hyperparameters: { n_estimators: 2 } },
      { hyperparameters: { n_estimators: 8 } },
    ],
  });
  const ids = (body.algorithms as { id: string }[]).map((a) => a.id);
  expect(new Set(ids).size).toBe(2);
});

it('omits a parameter switched back to Default and preserves fixed structured values', async () => {
  const { calls } = await openEditor();
  add('Features', 'x');
  add('Algoritmi', 'XGBoost');
  choose('Modalità n_estimators', 'fixed');
  choose('n_estimators', '0');
  choose('Modalità n_estimators', 'default');
  fireEvent.click(screen.getByText('Parametri avanzati'));
  choose('Modalità interaction_constraints', 'fixed');
  choose('interaction_constraints', '[64,32]');
  confirm();
  fireEvent.click(screen.getByRole('button', { name: 'Lancia Esperimento' }));
  await waitFor(() =>
    expect(calls.some((c) => c.path.endsWith('/experiment-batches'))).toBe(
      true,
    ),
  );
  expect(calls.at(-1)?.body).toMatchObject({
    algorithms: [{ hyperparameters: { interaction_constraints: [64, 32] } }],
  });
  expect(
    (calls.at(-1)?.body.algorithms as { hyperparameters: object }[])[0]
      .hyperparameters,
  ).not.toHaveProperty('n_estimators');
});

it.each([
  ['null', 'int | None', null],
  ['false', 'bool', false],
  ['0', 'int', 0],
  ['', 'str', ''],
  ['[64,32]', 'tuple[int]', [64, 32]],
  ['[[64],[64,32]]', 'JSON', [[64], [64, 32]]],
])('parses explicit %s as %s', (text, type, expected) =>
  expect(parseCandidate(text, type)).toEqual(expected),
);

it('removes an invalid candidate without transferring its invalid input to the next candidate', async () => {
  await openEditor();
  add('Algoritmi', 'XGBoost');
  choose('Modalità n_estimators', 'list');
  choose('n_estimators candidato 1', '2');
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi candidato n_estimators' }),
  );
  choose('n_estimators candidato 2', '4');
  choose('n_estimators candidato 1', '[');
  fireEvent.click(
    screen.getByRole('button', { name: 'Rimuovi n_estimators candidato 1' }),
  );
  const remaining = screen.getByLabelText(
    'n_estimators candidato 1',
  ) as HTMLInputElement;
  expect(remaining.value).toBe('4');
  expect(remaining.checkValidity()).toBe(true);
  confirm();
  expect(screen.queryByRole('dialog', { name: 'XGBoost' })).toBeNull();
});
