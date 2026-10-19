import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { add, choose, confirm, openEditor } from './canvasTestUtils';

afterEach(() => vi.unstubAllGlobals());

it('opens a categorized persistent catalog and retains its search when hidden', async () => {
  await openEditor();
  expect(
    screen.getByRole('region', { name: 'Editor esperimento' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('heading', { name: 'Catalogo Componenti' }),
  ).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: 'Percorso' })).toBeNull();
  expect(screen.queryByText('EmpiricML')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Aggiungi Preprocessing' }),
  );
  choose('Cerca nel catalogo', 'Simple');
  fireEvent.click(screen.getByRole('button', { name: 'Nascondi catalogo' }));
  const catalog = screen.getByRole('complementary');
  const toggle = within(catalog).getByRole('button', {
    name: 'Mostra catalogo',
  });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(toggle.getAttribute('aria-controls')).toBe('experiment-catalog');
  expect(within(catalog).queryAllByRole('button')).toHaveLength(1);
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Catalogo Componenti' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Mostra catalogo' }));
  expect(screen.getByLabelText('Cerca nel catalogo')).toHaveProperty(
    'value',
    'Simple',
  );
});

it('cancels only the top dialog and restores focus to its catalog card', async () => {
  const { close } = await openEditor();
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi Algoritmi' }));
  const card = screen.getByRole('button', { name: 'XGBoost' });
  card.focus();
  fireEvent.doubleClick(card);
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
  const step = screen.getByRole('button', { name: '1. SimpleImputer' });
  fireEvent.doubleClick(step);
  expect(
    screen.getByRole('button', { name: 'x' }).getAttribute('aria-pressed'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi passaggio' }));
  expect(screen.queryByRole('button', { name: '1. SimpleImputer' })).toBeNull();
  expect(screen.queryByRole('dialog', { name: 'SimpleImputer' })).toBeNull();
  expect(
    screen
      .getByRole('region', { name: 'Editor esperimento' })
      .contains(document.activeElement),
  ).toBe(true);
});

it('does not add on a single click and deduplicates double-clicked features', async () => {
  await openEditor();
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi Features' }));
  const card = screen.getByRole('button', { name: 'x' });
  const slot = screen.getByRole('region', { name: 'Features' });
  fireEvent.click(card);
  expect(within(slot).queryByText('x')).toBeNull();
  fireEvent.doubleClick(card);
  fireEvent.doubleClick(card);
  expect(within(slot).getAllByText('x')).toHaveLength(1);
});

it('keeps feature edits local until confirmation and discards cancellation', async () => {
  await openEditor();
  add('Preprocessing', 'SimpleImputer');
  fireEvent.click(screen.getByRole('button', { name: 'x' }));
  confirm();
  const step = screen.getByRole('button', { name: '1. SimpleImputer' });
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
