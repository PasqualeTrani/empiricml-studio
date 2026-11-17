import {
  LaboratoryPillars,
  cardPillars,
  overviewPillars,
} from './LaboratoryPillars';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProjectsView } from './ProjectsView';
import { ProjectDetailView } from './ProjectDetailView';
import { Project, Laboratory } from '../types/empiric';
import { columnLabel, formatValue } from './nativeResults';

const project: Project = {
  id: 'project',
  name: 'Research',
  description: '',
  createdAt: '2026-10-08T00:05:00+02:00',
  updatedAt: '2026-10-08T14:05:58Z',
  laboratories: [],
};

afterEach(() => vi.unstubAllGlobals());

it.each(['', '   ', 'Saved project description'])(
  'omits empty descriptions in ProjectHeader and retains saved text: %j',
  (description) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => [] })),
    );
    const props = { ...project, description };
    const view = render(
      <ProjectsView
        projects={[props]}
        onSelectProject={vi.fn()}
        onOpenNewProject={vi.fn()}
        onDeleteProject={vi.fn()}
      />,
    );
    const card = screen
      .getByRole('heading', { name: 'Research' })
      .closest('.project-card')!;
    const paragraph = card.querySelector('p');
    expect(paragraph?.textContent?.trim() ?? '').toBe(description.trim());
    expect(card.textContent).toContain('ott 26');
    view.unmount();
    const detail = render(
      <ProjectDetailView
        project={props}
        onBack={vi.fn()}
        onSelectLab={vi.fn()}
        onOpenNewLab={vi.fn()}
        onDeleteLab={vi.fn()}
      />,
    );
    const detailParagraph = detail.container
      .querySelector('h1')
      ?.parentElement?.querySelector('p');
    expect(detailParagraph?.textContent?.trim() ?? '').toBe(description.trim());
    if (!description.trim()) expect(detailParagraph ?? null).toBeNull();
  },
);

it('opens laboratory rows and isolates context actions', () => {
  const open = vi.fn(),
    remove = vi.fn();
  render(
    <ProjectDetailView
      project={{
        ...project,
        laboratories: [
          {
            id: 'lab',
            name: 'Lab',
            description: '',
            metrics: ['RMSE', 'MAE'],
            comparisonMode: 'statistical',
            comparisonDetail: 'Test di permutazione',
            alpha: 0.05,
            permutations: 200,
            allowedWorseFolds: 0,
            experiments: [{ status: 'completed' }, { status: 'running' }],
          } as Laboratory,
        ],
      }}
      initialSection="labs"
      onBack={vi.fn()}
      onSelectLab={open}
      onOpenNewLab={vi.fn()}
      onDeleteLab={remove}
    />,
  );
  const row = screen.getByRole('row', { name: 'Lab' });
  expect(row.textContent).toContain('RMSE, MAE');
  expect(row.textContent).toContain(
    'Test di permutazione; Alpha: 5%; Permutazioni: 200; Fold peggiori consentiti: 0',
  );
  fireEvent.contextMenu(row);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Elimina' }));
  expect(remove).toHaveBeenCalledWith('lab');
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(row);
  expect(open).toHaveBeenCalledWith('lab');
});

it('labels result timestamps once and keeps missing values empty', () => {
  const column = { name: 'timestamp_utc', type: 'String' };
  expect(columnLabel(column.name)).toBe('Data e ora');
  expect(formatValue('2026-10-08T23:05:59-02:00', column)).toBe(
    '2026-10-09 01:05 UTC',
  );
  expect(formatValue(null, column)).toBe('—');
});

it.each([cardPillars, overviewPillars])(
  'shows saved thresholds without numbered titles in both presentations',
  (presentation) => {
    const laboratory = {
      metrics: [],
      comparisonMode: 'threshold',
      comparisonDetail: 'Saved description',
    } as unknown as Laboratory;
    const view = render(
      <LaboratoryPillars laboratory={laboratory} presentation={presentation} />,
    );
    expect(screen.getByText('Saved description')).toBeTruthy();
    expect(screen.queryByText(/^\d\. /)).toBeNull();
    for (const [thresholdPercent, expected] of [
      [1.5, '1,5'],
      [0, '0'],
    ] as const) {
      view.rerender(
        <LaboratoryPillars
          laboratory={{ ...laboratory, thresholdPercent }}
          presentation={presentation}
        />,
      );
      expect(screen.getByText(`Soglia percentuale: ${expected}%`)).toBeTruthy();
    }
  },
);
