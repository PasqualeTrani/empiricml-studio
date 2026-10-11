import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { Laboratory, Project } from '../types/empiric';

const laboratory = {
  id: 'lab',
  name: 'Native results',
  metrics: ['RMSE', 'MAE'],
  experiments: [
    {
      id: 'a',
      nativeExperimentId: 1,
      name: 'Alpha',
      status: 'completed',
      configuration: emptyConfiguration(),
    },
    {
      id: 'b',
      nativeExperimentId: 2,
      name: 'Beta',
      status: 'completed',
      configuration: emptyConfiguration(),
    },
    { id: 'c', name: 'Pending', status: 'queued' },
  ],
  results: {
    columns: [
      { name: 'experiment_id', type: 'Int64' },
      { name: 'name', type: 'String' },
      { name: 'cv_mean_score_1', type: 'Float64' },
      { name: 'cv_mean_score_2', type: 'Float64' },
    ],
    rows: [
      {
        experiment_id: 1,
        name: 'Alpha',
        cv_mean_score_1: null,
        cv_mean_score_2: 2,
      },
      {
        experiment_id: 2,
        name: 'Beta',
        cv_mean_score_1: 0.125,
        cv_mean_score_2: 1,
      },
    ],
  },
} as unknown as Laboratory;

describe('native results interactions', () => {
  it('shows native columns, missing values last, queue separately and accessible details', () => {
    const inspect = vi.fn();
    render(
      <LaboratoryDetailView
        project={{ name: 'Research' } as Project}
        laboratory={laboratory}
        onBack={vi.fn()}
        onOpenNewExperiment={vi.fn()}
        onInspectExperiment={inspect}
      />,
    );
    const table = screen.getByRole('table', {
      name: 'Risultati degli esperimenti',
    });
    expect(within(table).getAllByRole('row')[2].textContent).toContain('Beta');
    expect(within(table).queryByText('Pending')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Score CV RMSE/ }));
    expect(within(table).getAllByRole('row')[2].textContent).toContain('Beta');
    fireEvent.keyDown(
      screen.getByRole('row', { name: 'Dettagli esperimento Beta' }),
      { key: 'Enter' },
    );
    expect(inspect).toHaveBeenCalledWith(laboratory.experiments[1]);
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'missing' },
    });
    expect(
      screen.getByText('Nessun esperimento corrisponde alla ricerca.'),
    ).toBeTruthy();
  });
});

it('keeps the focused experiment when metric metadata changes the default sort', async () => {
  const { act } = await import('@testing-library/react');
  const { NativeResultsTable } = await import('./NativeResultsTable');
  let resolveCatalog!: (value: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((resolve) => {
          resolveCatalog = resolve;
        }),
    ),
  );
  const inspect = vi.fn();
  const table = {
    ...laboratory.results,
    rows: laboratory.results.rows.map((row) => ({
      ...row,
      cv_mean_score_1: row.experiment_id === 1 ? 0.01 : 1,
    })),
  };
  try {
    render(
      <NativeResultsTable
        table={table}
        metrics={laboratory.metrics}
        experiments={laboratory.experiments}
        onInspect={inspect}
      />,
    );
    const alpha = screen.getByRole('row', {
      name: 'Dettagli esperimento Alpha',
    });
    alpha.focus();
    await act(async () =>
      resolveCatalog({
        ok: true,
        status: 200,
        json: async () => ({ metrics: [{ name: 'RMSE', minimize: true }] }),
      }),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('row', { name: 'Dettagli esperimento Alpha' }),
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(inspect).toHaveBeenCalledWith(laboratory.experiments[0]);
  } finally {
    vi.unstubAllGlobals();
  }
});
