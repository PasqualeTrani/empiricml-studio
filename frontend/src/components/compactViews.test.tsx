import {
  LaboratoryPillars,
  cardPillars,
  overviewPillars,
} from './LaboratoryPillars';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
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

it.each(['', '   ', 'Saved project description'])(
  'omits empty descriptions and retains saved text: %j',
  (description) => {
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
    const paragraph = card
      .querySelector('h2')
      ?.parentElement?.querySelector('p:not(.project-date)');
    expect(paragraph?.textContent?.trim() ?? '').toBe(description.trim());
    if (!description.trim()) expect(paragraph).toBeNull();
    expect(screen.queryByText(/Monitora i laboratori/)).toBeNull();
    expect(screen.getByText(/Aggiornato:/).textContent).toContain(
      '2026-10-08 14:05 UTC',
    );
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
      ?.parentElement?.querySelector('p:not(.project-date)');
    expect(detailParagraph?.textContent?.trim() ?? '').toBe(description.trim());
    if (!description.trim()) expect(detailParagraph).toBeNull();
    expect(screen.getByText(/Creato il/).textContent).toContain(
      '2026-10-07 22:05 UTC',
    );
  },
);

it('opens laboratories only through explicit controls', () => {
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
            metrics: ['RMSE'],
            experiments: [{ status: 'completed' }, { status: 'running' }],
          } as Laboratory,
        ],
      }}
      onBack={vi.fn()}
      onSelectLab={open}
      onOpenNewLab={vi.fn()}
      onDeleteLab={remove}
    />,
  );
  expect(screen.getByRole('heading', { name: /^Laboratori$/ })).toBeTruthy();
  const card = screen
    .getByRole('heading', { name: 'Lab' })
    .closest('.laboratory-card')!;
  expect(card.hasAttribute('tabindex')).toBe(false);
  expect(card.hasAttribute('role')).toBe(false);
  fireEvent.click(card);
  fireEvent.keyDown(card, { key: 'Enter' });
  fireEvent.keyDown(card, { key: ' ' });
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Elimina laboratorio Lab' }),
  );
  expect(remove).toHaveBeenCalledWith('lab');
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Visualizza dettagli' }));
  expect(open).toHaveBeenCalledWith('lab');
  expect(screen.getByText('1 completati')).toBeTruthy();
  expect(screen.getByText('1 in corso')).toBeTruthy();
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
