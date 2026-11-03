import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { add, confirm, openEditor, catalog } from './canvasTestUtils';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { catalogItems, PipelineEditor } from './CanvasCatalog';

afterEach(() => vi.unstubAllGlobals());
it('confirms target additions, cancels without mutation and removes them in the edit dialog', async () => {
  await openEditor();
  add('Trasformazioni Target', 'Log1pTarget');
  const targets = screen.getByRole('region', { name: 'Trasformazioni Target' });
  expect(within(targets).queryByText('Log1pTarget')).toBeNull();
  expect(screen.getByRole('dialog').textContent).toContain('y > -1');
  fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
  expect(within(targets).getByText('Target originale')).toBeTruthy();
  add('Trasformazioni Target', 'Log1pTarget');
  confirm();
  const node = within(targets).getByRole('button', { name: 'Log1pTarget' });
  expect(node.getAttribute('aria-disabled')).not.toBe('true');
  fireEvent.keyDown(node, { key: 'Enter' });
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi' }));
  expect(within(targets).getByText('Target originale')).toBeTruthy();
});
it('confirms a single baseline group and cancels a pending battery', async () => {
  await openEditor();
  const algorithms = screen.getByRole('region', { name: 'Algoritmi' });
  add('Algoritmi', 'Baseline native');
  expect(within(algorithms).queryByText('Baseline native')).toBeNull();
  expect(screen.getByText('linear_regression_base')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(within(algorithms).queryByText('Baseline native')).toBeNull();
  add('Algoritmi', 'Baseline native');
  confirm();
  expect(
    within(algorithms).getAllByRole('button', { name: 'Baseline native' }),
  ).toHaveLength(1);
  expect(
    within(screen.getByRole('complementary')).getByRole('button', {
      name: 'Baseline native',
    }),
  ).toHaveProperty('disabled', true);
});
it('keeps historical Identity editable while excluding it from new additions', async () => {
  const identity = {
    id: 'historical',
    transformer: 'Identity',
    parameters: { features: ['x'] },
  };
  await openEditor({ ...emptyConfiguration(), steps: [identity] });
  fireEvent.keyDown(screen.getByRole('button', { name: '1. Identity' }), {
    key: 'Enter',
  });
  confirm();
  expect(screen.getByRole('button', { name: '1. Identity' })).toBeTruthy();
  const items = catalogItems(
    {
      catalog: {
        ...catalog,
        transformers: [
          ...catalog.transformers,
          { name: 'Identity', parameters: [], description: '' },
        ],
      },
    } as PipelineEditor,
    'transformer',
  );
  expect(items.some((item) => item.name === 'Identity')).toBe(false);
});
