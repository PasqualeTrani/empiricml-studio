import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProjectData } from './ProjectData';
import { api } from '../api';

vi.mock('../api', () => ({ api: vi.fn(), post: vi.fn() }));
import type { ProjectDataset } from './types';

it.each(['running', 'failed'])(
  'keeps Dataset errors and deletion guards without badges (%s)',
  async (status) => {
    const dataset: ProjectDataset = {
      id: 'data',
      projectId: 'project',
      name: 'Numbers',
      description: '',
      origin: 'etl',
      source: {},
      currentVersionId: null,
      currentVersion: null,
      updatedAt: '2026-11-15T12:00:00Z',
      operation: {
        id: 'run',
        status,
        error: status === 'failed' ? 'Execution failed' : null,
      },
    };
    vi.mocked(api).mockImplementation(async (path) =>
      String(path).endsWith('/datasets') ? [dataset] : ([] as never),
    );
    render(
      <ProjectData
        projectId="project"
        initialSubTab="datasets"
        onOpen={vi.fn()}
      />,
    );
    const row = await screen.findByRole('row', { name: 'Numbers' });
    fireEvent.contextMenu(row);
    const remove = screen.getByRole('menuitem', { name: 'Elimina' });
    expect(remove.getAttribute('aria-disabled')).toBe(
      status === 'running' ? 'true' : null,
    );
    fireEvent.click(remove);
    expect(
      screen.queryByRole('dialog', { name: 'Elimina Dataset' }) !== null,
    ).toBe(status !== 'running');
    if (status === 'failed')
      expect(screen.getByRole('alert').textContent).toBe('Execution failed');
  },
);

it('keeps configuration and preview available for independent datasets but disables producer actions', async () => {
  const dataset = {
    id: 'standalone',
    name: 'Retained data',
    projectId: 'project',
    description: '',
    origin: 'independent',
    source: {},
    currentVersionId: null,
    currentVersion: null,
    operation: null,
    updatedAt: '',
  };
  vi.mocked(api).mockImplementation(async (path) =>
    String(path).endsWith('/datasets')
      ? [dataset]
      : String(path).endsWith('/preview')
        ? null
        : ([] as never),
  );
  render(
    <ProjectData
      projectId="project"
      initialSubTab="datasets"
      onOpen={vi.fn()}
    />,
  );
  const row = await screen.findByRole('row', { name: 'Retained data' });
  row.focus();
  fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
  for (const name of ['Genera dati', 'Schedula', 'Modifica'])
    expect(
      screen.getByRole('menuitem', { name }).getAttribute('aria-disabled'),
    ).toBe('true');
  expect(
    screen
      .getByRole('menuitem', { name: 'Configurazione' })
      .getAttribute('aria-disabled'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Anteprima dati' }));
  expect(
    await screen.findByRole('dialog', { name: 'Anteprima dati' }),
  ).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: 'Dataset' })).toBeNull();
});
