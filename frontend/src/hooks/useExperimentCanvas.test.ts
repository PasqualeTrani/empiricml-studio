import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PipelineEditor } from '../components/CanvasCatalog';
import { emptyConfiguration } from './usePipelineEditor';
import { useExperimentCanvas } from './useExperimentCanvas';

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
function setup() {
  const change = vi.fn();
  const editor = {
    config: {
      ...emptyConfiguration(),
      steps: [first, second],
      features: ['x', 'generated', 'z'],
      targetTransforms: [],
      algorithms: [
        {
          id: 'a',
          kind: 'manual',
          modelAlgorithm: 'XGBoost',
          hyperparameters: { n_estimators: 4 },
        },
        { id: 'b', kind: 'baseline' },
        {
          id: 'c',
          kind: 'manual',
          modelAlgorithm: 'XGBoost',
          hyperparameters: { n_estimators: 8 },
        },
      ],
    },
    change,
  } as unknown as PipelineEditor;
  const hook = renderHook(() => useExperimentCanvas(editor));
  return { ...hook, editor, change };
}
it('reorders existing steps without changing IDs or parameters', () => {
  const { result, editor, change } = setup();
  act(() => result.current.move(1, 0));
  expect(change).toHaveBeenCalledWith({ steps: [second, first] });
  expect(editor.config.steps).toEqual([first, second]);
  expect(change.mock.calls[0][0].steps[0]).toBe(second);
});
it('ignores missing sources, destinations and unchanged positions', () => {
  const { result, change } = setup();
  for (const [from, to] of [
    [-1, 0],
    [0, -1],
    [0, 2],
    [2, 0],
    [0, 0],
  ])
    act(() => result.current.move(from, to));
  expect(change).not.toHaveBeenCalled();
});
it('moves repeated algorithms and the entire baseline without changing their objects', () => {
  const { result, editor, change } = setup();
  act(() => result.current.moveAlgorithm(2, 0));
  const algorithms = change.mock.calls[0][0].algorithms;
  expect(algorithms.map((a: { id: string }) => a.id)).toEqual(['c', 'a', 'b']);
  expect(algorithms[0]).toBe(editor.config.algorithms[2]);
  act(() => result.current.moveAlgorithm(1, 0));
  expect(change.mock.calls[1][0].algorithms[0]).toBe(
    editor.config.algorithms[1],
  );
  editor.config.targetTransforms = ['Log1pTarget', 'SqrtTarget'];
  act(() => result.current.moveTarget(1, 0));
  expect(change).toHaveBeenLastCalledWith({
    targetTransforms: ['SqrtTarget', 'Log1pTarget'],
  });
});
it('keeps feature order local and reconciles removals and additions', () => {
  const { result, editor, change, rerender } = setup();
  act(() => result.current.moveFeature(2, 0));
  expect(result.current.featureOrder).toEqual(['z', 'x', 'generated']);
  expect(editor.config.features).toEqual(['x', 'generated', 'z']);
  expect(change).not.toHaveBeenCalled();
  editor.config.features = ['x', 'z', 'new'];
  rerender();
  expect(result.current.featureOrder).toEqual(['z', 'x', 'new']);
  editor.config.features = ['x', 'z', 'new', 'generated'];
  rerender();
  expect(result.current.featureOrder).toEqual(['z', 'x', 'new', 'generated']);
});
it('opens pending target additions without changing the composition and excludes Identity', () => {
  const { result, change } = setup();
  act(() => result.current.add('transformer', 'Identity'));
  expect(result.current.editing).toBeNull();
  act(() => result.current.add('target', 'Log1pTarget'));
  expect(result.current.editing).toEqual({
    kind: 'target',
    name: 'Log1pTarget',
    mode: 'add',
  });
  expect(change).not.toHaveBeenCalled();
});
it('removes by kind and stable identity, including repeated models and baseline', () => {
  const { result, change, editor } = setup();
  act(() => result.current.remove('model', 'c'));
  expect(change).toHaveBeenLastCalledWith({
    algorithms: editor.config.algorithms.slice(0, 2),
  });
  act(() => result.current.remove('model', 'b'));
  expect(change).toHaveBeenLastCalledWith({
    algorithms: [editor.config.algorithms[0], editor.config.algorithms[2]],
  });
  act(() => result.current.remove('transformer', 'first'));
  expect(change).toHaveBeenLastCalledWith({ steps: [second] });
  act(() => result.current.remove('feature', 'generated'));
  expect(change).toHaveBeenLastCalledWith({ features: ['x', 'z'] });
  editor.config.targetTransforms = ['Log1pTarget'];
  act(() => result.current.remove('target', 'Log1pTarget'));
  expect(change).toHaveBeenLastCalledWith({ targetTransforms: [] });
});
it('protects removal while submitting or configuring', () => {
  const { result, change, editor, rerender } = setup();
  editor.busy = true;
  rerender();
  act(() => result.current.remove('model', 'a'));
  editor.busy = false;
  act(() => result.current.setEditing({ kind: 'feature', name: 'x' }));
  act(() => result.current.remove('model', 'a'));
  expect(change).not.toHaveBeenCalled();
});
