import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useState } from 'react';
import { useFlowTranslation } from './useFlowTranslation';
import { layoutDataflows } from './dataflowLayout';
import type { EtlDefinition } from './types';
import type { Point } from '../knowledge/types';

const saved: EtlDefinition = {
  version: 2,
  output: 'b',
  nodes: ['a', 'b', 'c'].map((id) => ({
    id,
    operation: id === 'b' ? 'sort' : 'extract',
    label: id,
    parameters: {},
    position: { x: 0, y: 0 },
  })),
  edges: [{ id: 'edge', source: 'a', target: 'b', port: 'input' }],
};
const node = (id: string, position: Point) => ({ id, position });

it('previews locally, ignores secondary selection changes, commits once and cancels without writes', () => {
  const onChange = vi.fn();
  const { result } = renderHook(() => {
    const [positions, setPositions] = useState<Record<string, Point>>({});
    return {
      ...useFlowTranslation({
        definition: layoutDataflows(saved),
        savedDefinition: saved,
        readOnly: false,
        onChange,
        setPositions,
      }),
      positions,
    };
  });
  act(() => result.current.startDrag(node('a', { x: 0, y: 0 })));
  act(() => result.current.updateDrag(node('a', { x: 20, y: 40 })));
  act(() => result.current.updateDrag(node('c', { x: 60, y: 80 })));
  expect(result.current.positions).toEqual({
    a: { x: 20, y: 40 },
    b: { x: 280, y: 40 },
  });
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.cancelDrag());
  act(() => result.current.finishDrag(node('a', { x: 20, y: 40 })));
  expect(result.current.positions).toEqual({});
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.startDrag(node('a', { x: 0, y: 0 })));
  act(() => result.current.finishDrag(node('a', { x: 20, y: 40 })));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.lastCall![0].layout.flowOrigins.a).toEqual({
    x: 20,
    y: 40,
  });
});

it('prevents edits in consultation mode', () => {
  const onChange = vi.fn();
  const { result } = renderHook(() =>
    useFlowTranslation({
      definition: layoutDataflows(saved),
      savedDefinition: saved,
      readOnly: true,
      onChange,
      setPositions: vi.fn(),
    }),
  );
  act(() => result.current.startDrag(node('a', { x: 0, y: 0 })));
  act(() => result.current.move('a', { x: 24, y: 0 }));
  expect(result.current.dragging).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});
