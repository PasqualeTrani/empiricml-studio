import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { add, confirm, openEditor } from './canvasTestUtils';
afterEach(() => vi.unstubAllGlobals());

it('deletes selected components directly, restores focus and returns to an empty canvas', async () => {
  await openEditor();
  const canvas = screen.getByLabelText('Canvas esperimento');
  add('Features', 'x');
  const feature = within(canvas).getByRole('button', { name: 'x' });
  fireEvent.click(feature);
  fireEvent.keyDown(feature, { key: 'Delete' });
  expect(within(canvas).queryByRole('button', { name: 'x' })).toBeNull();
  expect(document.activeElement).toBe(canvas);
  add('Trasformazioni Target', 'Log1pTarget');
  confirm();
  fireEvent.contextMenu(
    within(canvas).getByRole('button', { name: 'log(1+x)' }),
    { clientX: 30, clientY: 50 },
  );
  fireEvent.click(screen.getByRole('menuitem', { name: 'Elimina Elemento' }));
  expect(canvas.querySelectorAll('.canvas-node')).toHaveLength(0);
  expect(within(canvas).queryByRole('button', { name: 'x' })).toBeNull();
});

it('Escape dismisses only the context menu and Delete ignores fields and dialogs', async () => {
  const { close } = await openEditor();
  add('Algoritmi', 'XGBoost');
  confirm();
  const node = within(screen.getByLabelText('Canvas esperimento')).getByRole(
    'button',
    { name: 'XGBoost' },
  );
  fireEvent.click(node);
  fireEvent.keyDown(screen.getByLabelText('Nome esperimento'), {
    key: 'Delete',
  });
  expect(node.isConnected).toBe(true);
  fireEvent.doubleClick(node);
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(node.isConnected).toBe(true);
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.contextMenu(node);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  expect(close).not.toHaveBeenCalled();
});

it('previews keyboard reorder without mutation and commits once, preserving repeated model identities', async () => {
  await openEditor();
  add('Algoritmi', 'XGBoost');
  confirm();
  add('Algoritmi', 'KNN');
  confirm();
  const canvas = screen.getByLabelText('Canvas esperimento');
  const node = within(canvas).getByRole('button', { name: 'KNN' });
  fireEvent.keyDown(node, { key: ' ' });
  fireEvent.keyDown(node, { key: 'ArrowUp' });
  expect(
    canvas.querySelectorAll('.slot-model')[0].getAttribute('aria-label'),
  ).toBe('XGBoost');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(
    canvas.querySelectorAll('.slot-model')[0].getAttribute('aria-label'),
  ).toBe('XGBoost');
  fireEvent.keyDown(node, { key: ' ' });
  fireEvent.keyDown(node, { key: 'ArrowUp' });
  fireEvent.keyDown(node, { key: ' ' });
  expect(
    canvas.querySelectorAll('.slot-model')[0].getAttribute('aria-label'),
  ).toBe('KNN');
});
