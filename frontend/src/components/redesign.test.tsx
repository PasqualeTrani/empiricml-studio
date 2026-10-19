import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProjectsView } from './ProjectsView';
import { ImportanceChart } from './ImportanceChart';
import { CanvasSlot } from './CanvasNodes';
import { Project } from '../types/empiric';

it('changes project layout and isolates card actions from navigation', () => {
  const open = vi.fn(),
    remove = vi.fn();
  const project: Project = {
    id: 'p',
    name: 'Research',
    description: '',
    createdAt: '2026-10-15T00:00:00Z',
    updatedAt: '2026-10-15T00:00:00Z',
    laboratories: [],
  };
  const view = render(
    <ProjectsView
      projects={[project]}
      onSelectProject={open}
      onDeleteProject={remove}
      onOpenNewProject={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Vista elenco' }));
  expect(view.container.querySelector('.project-list')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Azioni progetto Research' }),
  );
  expect(open).not.toHaveBeenCalled();
  const actions = screen.getByRole('group', {
    name: 'Azioni progetto Research',
  });
  fireEvent.click(
    within(actions).getByRole('button', { name: 'Elimina progetto Research' }),
  );
  expect(remove).toHaveBeenCalledWith('p');
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Vista griglia' }));
  expect(view.container.querySelector('.project-list')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Azioni progetto Research' }),
  );
  fireEvent.keyDown(
    screen.getByRole('button', { name: 'Elimina progetto Research' }),
    { key: 'Escape' },
  );
  expect(
    screen.queryByRole('group', { name: 'Azioni progetto Research' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Azioni progetto Research' }),
  );
});

it('starts empty sections collapsed and expands when contents arrive', () => {
  const view = render(<CanvasSlot kind="feature" count={0} onAdd={vi.fn()} />);
  expect(
    screen
      .getByRole('button', { name: 'Espandi Features' })
      .getAttribute('aria-expanded'),
  ).toBe('false');
  view.rerender(
    <CanvasSlot kind="feature" count={1} onAdd={vi.fn()}>
      feature
    </CanvasSlot>,
  );
  expect(
    screen
      .getByRole('button', { name: 'Comprimi Features' })
      .getAttribute('aria-expanded'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Comprimi Features' }));
  view.rerender(
    <CanvasSlot kind="feature" count={1} onAdd={vi.fn()}>
      feature
    </CanvasSlot>,
  );
  expect(screen.getByRole('button', { name: 'Espandi Features' })).toBeTruthy();
});

it('uses a left origin for nonnegative importance and a centered origin for negatives, preserving nulls', () => {
  const features = [20, 10, null].map((mean, index) => ({
    feature: `f${index}`,
    mean,
    folds: [mean],
    finiteFolds: mean === null ? 0 : 1,
  }));
  const view = render(<ImportanceChart features={features} />);
  const bars = () =>
    Array.from(view.container.querySelectorAll<HTMLElement>('.importance-bar'));
  expect(bars().map((bar) => [bar.style.left, bar.style.width])).toEqual([
    ['0%', '100%'],
    ['0%', '50%'],
  ]);
  expect(screen.getByText('Non definito')).toBeTruthy();
  view.rerender(
    <ImportanceChart
      features={[features[0], { ...features[1], mean: -10 }, features[2]]}
    />,
  );
  expect(bars().map((bar) => [bar.style.left, bar.style.width])).toEqual([
    ['50%', '50%'],
    ['25%', '25%'],
  ]);
  expect(view.container.querySelectorAll('.divergent')).toHaveLength(3);
});
