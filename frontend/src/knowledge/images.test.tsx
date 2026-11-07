import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { imageShape } from './useDiagramImages';
import { removeElements, snapEndpoint } from './geometry';
import { useDiagramHistory } from './useDiagramHistory';
import { flowNodes } from './diagramFlow';
import type { Definition } from './types';

it('fits uploaded images proportionally at the center of the viewport', () => {
  const image = imageShape(
    { id: 'asset', width: 2000, height: 1000 },
    { x: 100, y: 200 },
    '#EBD4CB',
    'photo.png',
  );
  expect([image.width, image.height, image.x, image.y]).toEqual([
    480, 240, -140, 80,
  ]);
  const portrait = imageShape(
    { id: 'portrait', width: 200, height: 1000 },
    { x: 0, y: 0 },
    '#EBD4CB',
    'portrait.jpg',
  );
  expect([portrait.width, portrait.height]).toEqual([64, 320]);
});

it('detaches image connections and restores the same asset through undo and redo', () => {
  const image = imageShape(
    { id: 'asset', width: 100, height: 50 },
    { x: 0, y: 0 },
    '#EBD4CB',
    'photo.png',
  );
  const definition: Definition = {
    version: 3,
    shapes: [image],
    connections: [
      {
        id: 'edge',
        kind: 'arrow',
        start: { shapeId: image.id, port: 'right' },
        end: { x: 200, y: 0 },
        control: { x: 0, y: 0 },
        color: '#EBD4CB',
      },
    ],
  };
  expect(snapEndpoint({ x: 50, y: 0 }, [image], 5)).toEqual({
    shapeId: image.id,
    port: 'right',
  });
  expect(flowNodes(definition, new Set())[0].type).toBe('image');
  const { result } = renderHook(() => useDiagramHistory(definition, () => {}));
  act(() =>
    result.current.change(removeElements(definition, new Set([image.id]))),
  );
  expect(result.current.value.connections[0].start).toEqual({ x: 50, y: 0 });
  act(() => result.current.undo());
  expect(result.current.value.shapes[0].assetId).toBe('asset');
  act(() => result.current.redo());
  expect(result.current.value.shapes).toEqual([]);
});
