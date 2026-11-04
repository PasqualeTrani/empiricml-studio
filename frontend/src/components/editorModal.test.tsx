import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  add,
  choose,
  confirm,
  openEditor,
  openCatalog,
} from './canvasTestUtils';

afterEach(() => vi.unstubAllGlobals());

it('replaces the toolbar contents and returns focus to the active category', async () => {
  await openEditor();
  expect(screen.queryByText('Anteprima pronta')).toBeNull();
  expect(screen.queryByText('Seleziona almeno una feature.')).toBeNull();
  expect(screen.queryByText(/valutazioni sui fold/)).toBeNull();
  const back = screen.getByRole('button', { name: 'Tutte le categorie' });
  expect(back).toHaveProperty('disabled', true);
  fireEvent.click(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: 'Preprocessing',
    }),
  );
  expect(screen.getByRole('button', { name: 'Standard Scaler' })).toBeTruthy();
  fireEvent.click(back);
  const category = within(screen.getByRole('complementary')).getByRole(
    'button',
    { name: 'Preprocessing' },
  );
  expect(document.activeElement).toBe(category);
  expect(screen.queryByRole('searchbox')).toBeNull();
  fireEvent.click(category);
  expect(screen.getByRole('button', { name: 'Simple Imputer' })).toBeTruthy();
});

it('cancels only the top dialog and restores focus to its catalog card', async () => {
  const { close } = await openEditor();
  openCatalog('Algoritmi');
  const card = screen.getByRole('button', { name: 'XGBoost' });
  card.focus();
  fireEvent.click(card);
  choose('Modalità n_estimators', 'fixed');
  choose('n_estimators', '99');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(card);
  expect(
    screen.getByRole('region', { name: 'Editor esperimento' }),
  ).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(1);
});

it('uses feature cards immediately and removes existing steps from configuration', async () => {
  await openEditor();
  add('Preprocessing', 'SimpleImputer');
  const features = screen.getByRole('group', { name: 'Feature del passaggio' });
  const feature = within(features).getByRole('button', { name: 'x' });
  fireEvent.click(feature);
  expect(feature.getAttribute('aria-pressed')).toBe('true');
  confirm();
  const step = screen.getByRole('button', { name: '1. Simple Imputer' });
  fireEvent.doubleClick(step);
  expect(
    screen.getByRole('button', { name: 'x' }).getAttribute('aria-pressed'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi passaggio' }));
  expect(
    screen.queryByRole('button', { name: '1. Simple Imputer' }),
  ).toBeNull();
  expect(screen.queryByRole('dialog', { name: 'SimpleImputer' })).toBeNull();
  expect(
    screen
      .getByRole('region', { name: 'Editor esperimento' })
      .contains(document.activeElement),
  ).toBe(true);
});

it('adds on a single click and deduplicates repeated feature clicks', async () => {
  await openEditor();
  openCatalog('Features');
  const card = screen.getByRole('button', { name: 'x' });
  const slot = screen.getByLabelText('Canvas esperimento');
  fireEvent.click(card);
  expect(within(slot).getAllByText('x')).toHaveLength(1);
  fireEvent.click(card);
  fireEvent.click(card);
  expect(within(slot).getAllByText('x')).toHaveLength(1);
});

it('keeps feature edits local until confirmation and discards cancellation', async () => {
  await openEditor();
  add('Preprocessing', 'SimpleImputer');
  fireEvent.click(screen.getByRole('button', { name: 'x' }));
  confirm();
  const step = screen.getByRole('button', { name: '1. Simple Imputer' });
  fireEvent.doubleClick(step);
  fireEvent.click(screen.getByRole('button', { name: 'x' }));
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  fireEvent.doubleClick(step);
  expect(
    screen.getByRole('button', { name: 'x' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

it('blocks dismissal during submission and restores it after an API failure', async () => {
  const { close } = await openEditor();
  add('Features', 'x');
  add('Algoritmi', 'XGBoost');
  confirm();
  let reject: (error: Error) => void = () => {};
  vi.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Lancia Esperimento' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Torna al laboratorio' }),
  ).toHaveProperty('disabled', true);
  await act(async () => reject(new Error('Submission failed')));
  expect(screen.getByRole('alert').textContent).toContain('Submission failed');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(1);
});
