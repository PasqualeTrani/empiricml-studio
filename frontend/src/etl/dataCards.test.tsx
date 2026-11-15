import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DatasetCard } from './DataCards';
import type { ProjectDataset } from './types';

it.each(['running', 'failed'])(
  'keeps Dataset errors and deletion guards without badges (%s)',
  (status) => {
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
    const open = vi.fn(),
      remove = vi.fn();
    const { container } = render(
      <DatasetCard
        dataset={dataset}
        sourceName="Source"
        onSelect={open}
        onDelete={remove}
      />,
    );
    expect(
      container.querySelector('.status-badge, .dataset-origin'),
    ).toBeNull();
    const button = screen.getByRole('button', {
      name: 'Elimina dataset Numbers',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(status === 'running');
    button.click();
    expect(open).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(status === 'running' ? 0 : 1);
    fireEvent.click(screen.getByRole('button', { name: 'Numbers' }));
    expect(open).toHaveBeenCalledOnce();
    if (status === 'failed')
      expect(screen.getByRole('alert').textContent).toBe('Execution failed');
  },
);
