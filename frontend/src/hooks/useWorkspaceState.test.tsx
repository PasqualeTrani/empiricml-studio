import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useWorkspaceState } from './useWorkspaceState';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const response = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});
afterEach(() => vi.unstubAllGlobals());

it('keeps the newest workspace snapshot when an older refresh finishes later', async () => {
  const old = deferred<ReturnType<typeof response>>();
  const current = deferred<ReturnType<typeof response>>();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise),
  );
  const hook = renderHook(() => useWorkspaceState());
  let refresh!: Promise<void>;
  act(() => {
    refresh = hook.result.current.refresh();
  });
  await act(async () => {
    current.resolve(response([{ id: 'new-project', laboratories: [] }]));
    await refresh;
  });
  expect(hook.result.current.projects.map((project) => project.id)).toEqual([
    'new-project',
  ]);
  await act(async () => {
    old.resolve(response([]));
    await old.promise;
  });
  expect(hook.result.current.projects.map((project) => project.id)).toEqual([
    'new-project',
  ]);
});

it.each(['success', 'failure'])(
  'ignores an older %s after a newer error',
  async (outcome) => {
    const old = deferred<ReturnType<typeof response>>();
    const current = deferred<ReturnType<typeof response>>();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(old.promise)
        .mockReturnValueOnce(current.promise),
    );
    const hook = renderHook(() => useWorkspaceState());
    let refresh!: Promise<void>;
    act(() => {
      refresh = hook.result.current.refresh();
    });
    await act(async () => {
      current.reject(new Error('Current failure'));
      await refresh;
    });
    await act(async () => {
      if (outcome === 'success') old.resolve(response([]));
      else old.reject(new Error('Old failure'));
    });
    expect(hook.result.current.loadError).toContain('Current failure');
    expect(hook.result.current.loading).toBe(false);
  },
);

it('ignores an older error after a newer success', async () => {
  const old = deferred<ReturnType<typeof response>>();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue(response([])),
  );
  const hook = renderHook(() => useWorkspaceState());
  await act(async () => {
    await hook.result.current.refresh();
  });
  await act(async () => {
    old.reject(new Error('Old failure'));
  });
  expect(hook.result.current.loadError).toBe('');
  expect(hook.result.current.loading).toBe(false);
});

it('applies completed polls while a newer poll is still pending and stops on cleanup', async () => {
  vi.useFakeTimers();
  try {
    const first = deferred<ReturnType<typeof response>>();
    const second = deferred<ReturnType<typeof response>>();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    vi.stubGlobal('fetch', fetch);
    const hook = renderHook(() => useWorkspaceState());
    act(() => vi.advanceTimersByTime(2000));
    await act(async () => {
      first.resolve(response([{ id: 'first', laboratories: [] }]));
    });
    expect(hook.result.current.projects[0].id).toBe('first');
    expect(hook.result.current.loading).toBe(false);
    hook.unmount();
    await act(async () => {
      second.resolve(response([]));
    });
    act(() => vi.advanceTimersByTime(4000));
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('returns to projects and clears the selected laboratory', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
  const hook = renderHook(() => useWorkspaceState());
  await act(async () => {});
  act(() => hook.result.current.setSelectedLabId('lab'));
  act(() => hook.result.current.setCurrentView('lab-detail'));
  const { workspaceActions } = await import('./workspaceActions');
  act(() => workspaceActions(hook.result.current).handleBackToProjects());
  expect(hook.result.current.currentView).toBe('projects');
  expect(hook.result.current.selectedLab).toBeNull();
});

it('publishes accepted batch experiments immediately and retains them through lagging polls', async () => {
  const project = {
    id: 'project',
    laboratories: [{ id: 'lab', experiments: [] }],
  };
  const fetch = vi.fn().mockResolvedValue(response([project]));
  vi.stubGlobal('fetch', fetch);
  const hook = renderHook(() => useWorkspaceState());
  await act(async () => {});
  const experiments = ['first', 'second'].map((id) => ({
    id,
    labId: 'lab',
    name: id,
    description: 'Accepted description',
    status: 'queued',
    nativeExperimentId: null,
  })) as import('../types/empiric').Experiment[];
  act(() => hook.result.current.acceptExperiments(experiments));
  expect(hook.result.current.projects[0].laboratories[0].experiments).toEqual(
    experiments,
  );
  await act(() => hook.result.current.refresh());
  expect(hook.result.current.projects[0].laboratories[0].experiments).toEqual(
    experiments,
  );
  const completed = experiments.map((experiment, index) => ({
    ...experiment,
    status: 'completed',
    nativeExperimentId: index + 10,
  }));
  fetch.mockResolvedValue(
    response([
      { ...project, laboratories: [{ id: 'lab', experiments: completed }] },
    ]),
  );
  await act(() => hook.result.current.refresh());
  expect(hook.result.current.projects[0].laboratories[0].experiments).toEqual(
    completed,
  );
});

it('preserves accepted Best revisions against stale polling, including deletion', async () => {
  const snapshot = (bestExperimentId: string | null, bestRevision: number) => [
    {
      id: 'project',
      laboratories: [
        { id: 'lab', experiments: [], bestExperimentId, bestRevision },
      ],
    },
  ];
  const fetch = vi.fn().mockResolvedValue(response(snapshot('first', 1)));
  vi.stubGlobal('fetch', fetch);
  const hook = renderHook(() => useWorkspaceState());
  await act(async () => {
    await hook.result.current.refresh();
  });
  act(() =>
    hook.result.current.acceptBest('lab', {
      bestExperimentId: 'second',
      bestRevision: 2,
    }),
  );
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.selectedLab).toBeNull();
  expect(hook.result.current.projects[0].laboratories[0].bestExperimentId).toBe(
    'second',
  );
  act(() =>
    hook.result.current.acceptBest('lab', {
      bestExperimentId: null,
      bestRevision: 3,
    }),
  );
  fetch.mockResolvedValue(response(snapshot('second', 2)));
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(
    hook.result.current.projects[0].laboratories[0].bestExperimentId,
  ).toBeNull();
  fetch.mockResolvedValue(response(snapshot('third', 4)));
  await act(async () => {
    await hook.result.current.refresh();
  });
  expect(hook.result.current.projects[0].laboratories[0].bestExperimentId).toBe(
    'third',
  );
});
