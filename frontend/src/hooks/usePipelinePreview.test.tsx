import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { emptyConfiguration } from './usePipelineEditor';
import { usePipelinePreview } from './usePipelinePreview';

it('discards a preview response after the configuration changes', async () => {
  vi.useFakeTimers();
  let resolveOld: (value: unknown) => void = () => undefined;
  const old = new Promise((resolve) => {
    resolveOld = resolve;
  });
  const response = (body: unknown) => ({
    ok: true,
    status: 200,
    json: async () => body,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((path: string, options: RequestInit) => {
      if (options.method === 'POST') {
        const config = JSON.parse(options.body as string);
        return config.steps[0]?.id === 'old'
          ? old
          : Promise.resolve(response({ id: 'new' }));
      }
      return Promise.resolve(
        response({
          status: 'completed',
          result: {
            steps: [],
            columns: [{ name: 'new column', type: 'Float64' }],
            invalidFeatures: [],
          },
        }),
      );
    }),
  );
  try {
    const { result, rerender } = renderHook(
      ({ config }) => usePipelinePreview('lab', config, true),
      {
        initialProps: {
          config: {
            ...emptyConfiguration(),
            steps: [{ id: 'old', transformer: 'Old', parameters: {} }],
          },
        },
      },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    rerender({
      config: {
        ...emptyConfiguration(),
        steps: [{ id: 'new', transformer: 'New', parameters: {} }],
      },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(result.current.preview?.columns[0].name).toBe('new column');
    await act(async () => {
      resolveOld(response({ id: 'old' }));
    });
    expect(result.current.preview?.columns[0].name).toBe('new column');
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('keeps only matching schemas and does not rerun transformers for model edits', async () => {
  vi.useFakeTimers();
  const steps = ['first', 'second'].map((id) => ({
    id,
    transformer: 'PowerFeatures',
    parameters: { features: ['x'] },
  }));
  const response = (body: unknown) => ({
    ok: true,
    status: 200,
    json: async () => body,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((path: string, options: RequestInit) =>
      Promise.resolve(
        response(
          options.method === 'POST'
            ? { id: 'job' }
            : {
                status: 'completed',
                result: {
                  steps: steps.map((step) => ({
                    stepId: step.id,
                    columns: [{ name: step.id, type: 'Float64' }],
                    created: [step.id],
                    removed: [],
                    replaced: [],
                  })),
                  columns: [{ name: 'second', type: 'Float64' }],
                  invalidFeatures: [],
                  blockedStep: null,
                },
              },
        ),
      ),
    ),
  );
  try {
    const config = { ...emptyConfiguration(), steps };
    const { result, rerender } = renderHook(
      ({ value }) => usePipelinePreview('lab', value, true),
      { initialProps: { value: config } },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(result.current.preview?.steps).toHaveLength(2);
    const count = vi.mocked(fetch).mock.calls.length;
    rerender({
      value: {
        ...config,
        name: 'Renamed',
        targetTransform: 'Log1pTarget',
        features: ['second'],
        hyperparameters: { n_estimators: 5 },
      },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(vi.mocked(fetch).mock.calls).toHaveLength(count);
    rerender({
      value: {
        ...config,
        steps: [steps[0], { ...steps[1], parameters: { features: ['other'] } }],
      },
    });
    expect(result.current.preview?.steps).toHaveLength(1);
    rerender({ value: { ...config, steps: [...steps].reverse() } });
    expect(result.current.preview?.steps).toHaveLength(0);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
