import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../api';
import { waitForJob } from '../hooks/usePipelinePreview';
import { useTrainingPreview } from './useTrainingPreview';
import type { Preview } from '../types/empiric';
vi.mock('../api', () => ({ api: vi.fn() }));
vi.mock('../hooks/usePipelinePreview', () => ({ waitForJob: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
const key = (datasetId: string) =>
  JSON.stringify({
    datasetId,
    version: datasetId,
    target: 'y',
    problem: 'regression',
    steps: [],
  });
const schema: Preview = {
  steps: [],
  columns: [{ name: 'x', type: 'Float64' }],
  invalidFeatures: [],
  blockedStep: null,
};

it('invalidates a changed dataset immediately and ignores its obsolete response', async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue({ id: 'job' });
  let completeOld!: (value: Preview) => void;
  vi.mocked(waitForJob)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        completeOld = resolve;
      }),
    )
    .mockResolvedValueOnce(schema);
  const hook = renderHook(
    ({ dataset }) => useTrainingPreview('project', key(dataset), ['x']),
    { initialProps: { dataset: 'first' } },
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
  hook.rerender({ dataset: 'second' });
  expect(hook.result.current.previewReady).toBe(false);
  await act(async () => {
    completeOld({
      ...schema,
      columns: [{ name: 'obsolete', type: 'Float64' }],
    });
  });
  expect(hook.result.current.preview).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
  expect(hook.result.current.previewReady).toBe(true);
  expect(hook.result.current.preview?.columns[0].name).toBe('x');
});

it('keeps unavailable selections visible without rerunning previews for feature changes', async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue({ id: 'job' });
  vi.mocked(waitForJob).mockResolvedValue(schema);
  const hook = renderHook(
    ({ features }) => useTrainingPreview('project', key('data'), features),
    { initialProps: { features: ['x'] } },
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
  hook.rerender({ features: ['x', 'missing'] });
  expect(hook.result.current.preview?.invalidFeatures).toEqual(['missing']);
  expect(api).toHaveBeenCalledTimes(1);
});
