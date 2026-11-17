import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { KnowledgeSection } from '../components/KnowledgeSection';
import { ProjectData } from '../etl/ProjectData';
import { api, post } from '../api';
import { usePythonNotebook } from './usePythonNotebook';

vi.mock('../api', () => ({ api: vi.fn(), post: vi.fn() }));
beforeEach(() => {
  vi.mocked(api).mockResolvedValue([]);
});

it('keeps the canvas on diagrams and adds a separate Python collection', async () => {
  const view = render(
    <KnowledgeSection projectId="project" tab="diagrams" onOpen={vi.fn()} />,
  );
  expect(screen.queryByRole('tab', { name: 'Dashboard' })).toBeNull();

  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/projects/project/diagrams'),
  );
  expect(screen.getByRole('button', { name: 'Nuovo schema' })).toBeTruthy();
  view.rerender(
    <KnowledgeSection
      projectId="project"
      tab="python-notebooks"
      onOpen={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/projects/project/python-notebooks'),
  );
  expect(screen.getByRole('button', { name: 'Nuovo notebook' })).toBeTruthy();
});

it('opens Dashboard creation under Data without accidental ETL creation', async () => {
  render(
    <ProjectData
      projectId="project"
      initialSubTab="dashboard"
      onOpen={vi.fn()}
    />,
  );

  expect(
    (
      screen.getByRole('button', {
        name: 'Nuova dashboard',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
  expect(screen.queryByRole('button', { name: 'Nuovo ETL' })).toBeNull();
  expect(screen.getByRole('table', { name: 'Dashboard' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Nuova dashboard' }));
  expect(screen.getByRole('dialog', { name: 'Nuova dashboard' })).toBeTruthy();
  await waitFor(() => expect(api).toHaveBeenCalled());
});

it('keeps the current editor mounted when another tab activates a new environment', async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue({ activeVersion: 'first' });
  vi.mocked(post).mockClear();
  vi.mocked(post).mockResolvedValue({
    url: 'http://localhost:3002/launch',
    origin: 'http://localhost:3002',
  });
  const hook = renderHook(() =>
    usePythonNotebook({
      id: 'notebook',
      projectId: 'project',
      title: 'Analysis',
      revision: 1,
      createdAt: '',
      updatedAt: '',
      resourceType: 'python-notebook',
    }),
  );
  try {
    await act(async () => {});
    expect(post).toHaveBeenCalledTimes(1);
    const launch = hook.result.current.launch;
    vi.mocked(api).mockResolvedValue({ activeVersion: 'second' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(hook.result.current.launch).toBe(launch);
    await act(async () => hook.result.current.retry());
    expect(post).toHaveBeenCalledTimes(2);
  } finally {
    hook.unmount();
    vi.useRealTimers();
  }
});
