import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { Laboratory, Project } from '../types/empiric';

const laboratory = {
  id: 'lab',
  name: 'Native results',
  metrics: ['RMSE', 'MAE'],
  experiments: [
    { id: 'a', nativeExperimentId: 1, name: 'Alpha', status: 'completed' },
    { id: 'b', nativeExperimentId: 2, name: 'Beta', status: 'completed' },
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
