import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PipelineEditor } from '../components/CanvasCatalog';
import { emptyConfiguration } from './usePipelineEditor';
import { useExperimentCanvas } from './useExperimentCanvas';

it('reorders existing step objects without changing IDs or parameters', () => {
  const first = {
    id: 'first',
    transformer: 'SimpleImputer',
    parameters: { features: [' x '] },
  };
  const second = {
    id: 'second',
    transformer: 'StandardScaler',
    parameters: { features: ['generated'], suffix: '_scaled' },
  };
  const change = vi.fn();
  const editor = {
    config: { ...emptyConfiguration(), steps: [first, second] },
    change,
  } as unknown as PipelineEditor;
  const { result } = renderHook(() => useExperimentCanvas(editor));
  act(() => result.current.move(1, 0));
  expect(change).toHaveBeenCalledWith({ steps: [second, first] });
  expect(editor.config.steps).toEqual([first, second]);
  expect(change.mock.calls[0][0].steps[0]).toBe(second);
  expect(change.mock.calls[0][0].steps[1]).toBe(first);
});

it('ignores destinations or sources that no longer exist', () => {
  const change = vi.fn();
  const editor = {
    config: {
      ...emptyConfiguration(),
      steps: [{ id: 'only', transformer: 'StandardScaler', parameters: {} }],
    },
    change,
  } as unknown as PipelineEditor;
  const { result } = renderHook(() => useExperimentCanvas(editor));
  for (const [from, to] of [
    [-1, 0],
    [0, -1],
    [0, 1],
    [1, 0],
    [0, 0],
  ])
    act(() => result.current.move(from, to));
  expect(change).not.toHaveBeenCalled();
});
