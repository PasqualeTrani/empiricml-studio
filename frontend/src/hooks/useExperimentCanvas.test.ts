import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DragEndEvent } from '@dnd-kit/react';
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
it('commits only a valid drop and accepts catalog additions anywhere on the sheet', () => {
  const { result, change } = setup();
  const source = { data: { kind: 'transformer', nodeId: 'second' } };
  const target = { data: { kind: 'transformer', nodeId: 'first' } };
  const drop = (source: unknown, target: unknown, canceled = false) =>
    act(() =>
      result.current.drop({
        canceled,
        operation: { source, target },
      } as DragEndEvent),
    );
  drop(source, target, true);
  drop(source, null);
  drop(source, { data: { sheet: true } });
  drop(source, { data: { kind: 'feature', nodeId: 'x' } });
  expect(change).not.toHaveBeenCalled();
  drop(source, target);
  expect(change).toHaveBeenCalledWith({ steps: [second, first] });
  drop(
    { data: { catalog: true, kind: 'feature', name: 'new' } },
    { data: { sheet: true } },
  );
  expect(change).toHaveBeenCalledWith({
    features: ['x', 'generated', 'z', 'new'],
  });
});

it('cancels a release outside the group even if the dragged card still overlaps a destination', () => {
  const { result, change } = setup();
  const group = document.createElement('section');
  group.className = 'canvas-slot';
  const viewport = document.createElement('div');
  viewport.className = 'canvas-viewport';
  viewport.append(group);
  const element = document.createElement('div');
  group.append(element);
  vi.spyOn(group, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    right: 100,
    top: 0,
    bottom: 200,
  } as DOMRect);
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    right: 400,
    top: 0,
    bottom: 200,
  } as DOMRect);
  const event = {
    canceled: false,
    nativeEvent: new MouseEvent('pointerup', { clientX: 110, clientY: 50 }),
    operation: {
      source: { data: { kind: 'transformer', nodeId: 'second' } },
      target: { data: { kind: 'transformer', nodeId: 'first' }, element },
    },
  } as unknown as DragEndEvent;
  act(() => result.current.drop(event));
  expect(change).not.toHaveBeenCalled();
});
