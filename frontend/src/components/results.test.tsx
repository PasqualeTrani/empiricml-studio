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
  it('shows native columns, missing values last, pending rows inline and accessible details', () => {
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
    expect(within(table).getAllByRole('row')[3].textContent).toContain('Beta');
    expect(within(table).getByText('Pending')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Score CV RMSE/ }));
    expect(within(table).getAllByRole('row')[3].textContent).toContain('Beta');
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

it('merges persisted scores, keeps groups and resets a hidden sort without resetting compact mode on polling', async () => {
  const table = {
    ...laboratory.results,
    columns: [
      ...laboratory.results.columns,
      { name: 'train_mean_score_1', type: 'Float64' },
      { name: 'cv_std_score_1', type: 'Float64' },
      { name: 'timestamp_utc', type: 'String' },
    ],
    rows: laboratory.results.rows.map((row) => ({
      ...row,
      timestamp_utc: row.name === 'Alpha' ? '2026-01-02' : '2026-01-01',
    })),
  };
  const current = {
    ...laboratory,
    results: table,
    experiments: laboratory.experiments.map((experiment) => ({
      ...experiment,
      result:
        experiment.id === 'b'
          ? ({
              testEvaluation: {
                datasetId: 'test',
                metrics: [
                  { name: 'RMSE', testScore: 3.125, cvOverfittingPercent: -5 },
                  { name: 'MAE', testScore: 2, cvOverfittingPercent: 0 },
                ],
              },
            } as unknown as import('../types/empiric').Result)
          : null,
    })),
  };
  const props = {
    project: { name: 'Research' } as Project,
    laboratory: current,
    onBack: vi.fn(),
    onOpenNewExperiment: vi.fn(),
    onInspectExperiment: vi.fn(),
  };
  const view = render(<LaboratoryDetailView {...props} />);
  expect(screen.queryByRole('button', { name: /Score training/ })).toBeNull();
  expect(screen.queryByText('Associa test set')).toBeNull();
  expect(screen.queryByText('Valutazione finale sul test set')).toBeNull();
  const beta = screen.getByRole('row', { name: 'Dettagli esperimento Beta' });
  expect(beta.textContent).toContain('3,125');
  expect(beta.textContent).toContain('-5');
  fireEvent.click(screen.getByRole('button', { name: 'Data e ora' }));
  fireEvent.click(screen.getByRole('button', { name: 'Data e ora' }));
  const toggle = screen.getByRole('switch', { name: 'Vista Compatta' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  const resultTable = screen.getByRole('table', {
    name: 'Risultati degli esperimenti',
  });
  const headings = within(resultTable).getAllByRole('columnheader').slice(4);
  expect(headings.map((h) => h.textContent)).toEqual([
    'ID',
    'Nome esperimento',
    'Descrizione',
    ...['Score CV', 'Overfitting (%)', 'Score Test', 'CV Overfitting (%)'],
    ...['Score CV', 'Overfitting (%)', 'Score Test', 'CV Overfitting (%)'],
  ]);
  const groups = within(resultTable)
    .getAllByRole('columnheader')
    .filter((h) => h.getAttribute('scope') === 'colgroup');
  expect(groups.map((h) => h.getAttribute('colspan'))).toEqual(['3', '4', '4']);
  expect(within(resultTable).getAllByRole('row')[3].textContent).toContain(
    'Beta',
  );
  const cells = within(
    screen.getByRole('row', { name: 'Dettagli esperimento Alpha' }),
  ).getAllByRole('cell');
  expect(cells[6].textContent).toBe('');
  expect(cells[7].textContent).toBe('');
  for (let i = 0; i < 2; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Score Test RMSE' }));
    expect(within(resultTable).getAllByRole('row')[3].textContent).toContain(
      'Beta',
    );
  }
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Alpha' },
  });
  view.rerender(
    <LaboratoryDetailView {...props} laboratory={{ ...current }} />,
  );
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(
    screen.queryByRole('row', { name: 'Dettagli esperimento Beta' }),
  ).toBeNull();
  view.unmount();
  render(<LaboratoryDetailView {...props} />);
  expect(
    screen
      .getByRole('switch', { name: 'Vista Compatta' })
      .getAttribute('aria-checked'),
  ).toBe('false');
});

it('sorts IDs numerically descending and preserves explicit sorting until compact mode hides its column', () => {
  const current = {
    ...laboratory,
    experiments: [2, 10, 1].map((id) => ({
      ...laboratory.experiments[0],
      id: String(id),
      nativeExperimentId: id,
      name: `Run ${id}`,
    })),
    results: {
      columns: [
        ...laboratory.results.columns,
        { name: 'timestamp_utc', type: 'String' },
      ],
      rows: [2, 10, 1].map((id) => ({
        experiment_id: id,
        name: `Run ${id}`,
        cv_mean_score_1: id,
        timestamp_utc: `2026-01-${String(id).padStart(2, '0')}`,
      })),
    },
  };
  const props = {
    project: { name: 'Research' } as Project,
    laboratory: current,
    onBack: vi.fn(),
    onOpenNewExperiment: vi.fn(),
    onInspectExperiment: vi.fn(),
  };
  const view = render(<LaboratoryDetailView {...props} />);
  const order = () =>
    screen
      .getAllByRole('row')
      .filter((row) => row.hasAttribute('aria-label'))
      .map((row) => row.getAttribute('aria-label'));
  expect(order()).toEqual(
    [10, 2, 1].map((id) => `Dettagli esperimento Run ${id}`),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Data e ora' }));
  expect(order()[0]).toContain('Run 1');
  view.rerender(
    <LaboratoryDetailView {...props} laboratory={structuredClone(current)} />,
  );
  expect(order()[0]).toBe('Dettagli esperimento Run 1');
  fireEvent.click(screen.getByRole('switch', { name: 'Vista Compatta' }));
  expect(order()).toEqual(
    [10, 2, 1].map((id) => `Dettagli esperimento Run ${id}`),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Nome esperimento' }));
  const chosen = order();
  fireEvent.click(screen.getByRole('switch', { name: 'Vista Compatta' }));
  expect(order()).toEqual(chosen);
});

it('keeps UUID row identity through queue, execution, completion and failure without invented results', () => {
  const inspect = vi.fn();
  const experiment = {
    ...laboratory.experiments[0],
    id: 'queued',
    name: 'Accepted',
    description: 'Immediate description',
    status: 'queued',
    nativeExperimentId: null,
  } as Laboratory['experiments'][number];
  const current = {
    ...laboratory,
    experiments: [experiment],
    results: { columns: [], rows: [] },
  };
  const props = {
    project: { name: 'Project' } as Project,
    laboratory: current,
    onBack: vi.fn(),
    onOpenNewExperiment: vi.fn(),
    onInspectExperiment: inspect,
  };
  const view = render(<LaboratoryDetailView {...props} />);
  const row = screen.getByText('Accepted').closest('tr')!;
  expect(within(row).getByRole('img', { name: 'In coda' })).toBeTruthy();
  expect(within(row).getAllByRole('cell')[1].textContent).toBe('');
  expect(within(row).getByText('Immediate description')).toBeTruthy();
  fireEvent.click(row);
  expect(inspect).not.toHaveBeenCalled();
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{
        ...current,
        experiments: [{ ...experiment, status: 'running' }],
      }}
    />,
  );
  expect(screen.getByText('Accepted').closest('tr')).toBe(row);
  expect(
    within(row)
      .getByRole('img', { name: 'In esecuzione' })
      .querySelector('.status-spinner'),
  ).toBeTruthy();
  const completed = {
    ...experiment,
    status: 'completed',
    nativeExperimentId: 42,
  } as typeof experiment;
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{
        ...current,
        experiments: [completed],
        results: {
          columns: [],
          rows: [
            {
              experiment_id: 42,
              name: 'Accepted',
              description: 'Immediate description',
              cv_mean_score_1: 2,
            },
          ],
        },
      }}
    />,
  );
  expect(screen.getByText('Accepted').closest('tr')).toBe(row);
  expect(within(row).getAllByRole('cell')[1].textContent).toBe('42');
  expect(within(row).getByRole('checkbox')).toBeTruthy();
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{
        ...current,
        experiments: [{ ...experiment, status: 'interrupted' }],
      }}
    />,
  );
  expect(within(row).getAllByRole('cell')[1].textContent).toBe('');
  expect(within(row).queryByRole('checkbox')).toBeTruthy();
  fireEvent.click(row);
  expect(inspect).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'interrupted' }),
  );
});

it('pins running then queued jobs newest first while preserving terminal sorting and filtering', () => {
  const active = [
    {
      id: 'q1',
      name: 'Queued older',
      status: 'queued',
      createdAt: '2026-01-01',
    },
    {
      id: 'r1',
      name: 'Running older',
      status: 'running',
      createdAt: '2026-01-01',
    },
    {
      id: 'q2',
      name: 'Queued newer',
      status: 'queued',
      createdAt: '2026-01-02',
    },
    {
      id: 'r2',
      name: 'Running newer',
      status: 'running',
      createdAt: '2026-01-02',
    },
  ] as Laboratory['experiments'];
  render(
    <LaboratoryDetailView
      project={{ name: 'Project' } as Project}
      laboratory={{
        ...laboratory,
        experiments: [...laboratory.experiments.slice(0, 2), ...active],
      }}
      onBack={vi.fn()}
      onOpenNewExperiment={vi.fn()}
      onInspectExperiment={vi.fn()}
    />,
  );
  const order = () =>
    Array.from(document.querySelectorAll('.native-table tbody tr')).map(
      (row) => row.children[2].textContent,
    );
  expect(order()).toEqual([
    'Running newer',
    'Running older',
    'Queued newer',
    'Queued older',
    'Beta',
    'Alpha',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Nome esperimento' }));
  expect(order()).toEqual([
    'Running newer',
    'Running older',
    'Queued newer',
    'Queued older',
    'Alpha',
    'Beta',
  ]);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'older' },
  });
  expect(order()).toEqual(['Running older', 'Queued older']);
});

it('limits stopped and failed selections to eligible actions and shows the persistent medal in compact mode', () => {
  const current = {
    ...laboratory,
    bestExperimentId: 'a',
    experiments: laboratory.experiments.slice(0, 2).map((item, index) => ({
      ...item,
      status: index ? 'stopped' : 'completed',
    })),
  } as Laboratory;
  const props = {
    project: { name: 'Project' } as Project,
    laboratory: current,
    onBack: vi.fn(),
    onOpenNewExperiment: vi.fn(),
    onInspectExperiment: vi.fn(),
  };
  const view = render(<LaboratoryDetailView {...props} />);
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Seleziona esperimento Beta' }),
  );
  expect(screen.getByRole('button', { name: 'Usa come Bozza' })).toHaveProperty(
    'disabled',
    false,
  );
  expect(screen.getByRole('button', { name: 'Elimina' })).toHaveProperty(
    'disabled',
    false,
  );
  for (const name of [
    'Best',
    'Importanza Features',
    'Selezione Automatica Features',
  ])
    expect(screen.getByRole('button', { name })).toHaveProperty(
      'disabled',
      true,
    );
  fireEvent.click(screen.getByRole('switch', { name: 'Vista Compatta' }));
  expect(
    screen.getByRole('img', { name: 'Best' }).closest('tr')?.textContent,
  ).toContain('Alpha');
  expect(
    screen.getByText('Beta').closest('tr')?.querySelector('.best-value'),
  ).toBeNull();
  view.rerender(
    <LaboratoryDetailView
      {...props}
      laboratory={{
        ...current,
        experiments: current.experiments.map((item) =>
          item.id === 'b' ? { ...item, status: 'failed' } : item,
        ),
      }}
    />,
  );
  expect(screen.getByRole('button', { name: 'Usa come Bozza' })).toHaveProperty(
    'disabled',
    true,
  );
});
