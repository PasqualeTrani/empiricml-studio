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
        return config.name === 'old'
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
      { initialProps: { config: { ...emptyConfiguration(), name: 'old' } } },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    rerender({ config: { ...emptyConfiguration(), name: 'new' } });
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
