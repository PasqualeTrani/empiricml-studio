import { expect, it } from 'vitest';
import { addElement } from './geometry';
import { elementsInRect, translateSelection } from './selectionGeometry';
import { COLORS, type Definition } from './types';

function fixture(): Definition {
  let definition: Definition = { version: 3, shapes: [], connections: [] };
  for (const kind of ['text', 'rectangle', 'image'] as const)
    definition = addElement(
      definition,
      kind,
      { x: definition.shapes.length * 300, y: 100 },
      COLORS[0],
    );
  return {
    ...definition,
    connections: [
      {
        id: 'line',
        kind: 'line' as const,
        start: { x: 0, y: 300 },
        end: { x: 200, y: 300 },
        control: { x: 100, y: 300 },
        color: COLORS[0],
      },
      {
        id: 'curve',
        kind: 'curved-arrow' as const,
        start: { x: 0, y: 500 },
        end: { x: 200, y: 500 },
        control: { x: 100, y: 100 },
        color: COLORS[0],
      },
    ],
  };
}
it('selects intersecting text, images and lines without their technical endpoints', () => {
  const def = fixture();
  expect(
    elementsInRect(def, { x: -100, y: 20, width: 800, height: 160 }),
  ).toEqual(new Set(def.shapes.map((s) => s.id)));
  expect(elementsInRect(def, { x: 90, y: 295, width: 20, height: 10 })).toEqual(
    new Set(['line', 'curve']),
  );
  // The control point itself lies outside the visible curve.
  expect(
    elementsInRect(def, { x: 90, y: 95, width: 20, height: 10 }).has('curve'),
  ).toBe(false);
  expect(elementsInRect(def, { x: 100, y: 300, width: 0, height: 0 })).toEqual(
    new Set(['line', 'curve']),
  );
});
it('translates mixed selections once from the gesture origin while retaining all attachments', () => {
  const def = fixture();
  def.connections[0].start = {
    shapeId: def.shapes[0].id,
    port: 'right',
  };
  def.connections[0].end = { shapeId: def.shapes[1].id, port: 'left' };
  const selected = new Set([def.shapes[0].id, 'line', 'curve']);
  const next = translateSelection(def, selected, { x: 40, y: 20 });
  expect(next.shapes[0].x).toBe(def.shapes[0].x + 40);
  expect(next.shapes[1]).toBe(def.shapes[1]);
  expect(next.connections[0].start).toEqual(def.connections[0].start);
  expect(next.connections[0].end).toEqual(def.connections[0].end);
  expect(next.connections[1]).toMatchObject({
    start: { x: 40, y: 520 },
    end: { x: 240, y: 520 },
    control: { x: 140, y: 120 },
  });
  expect(translateSelection(def, selected, { x: 50, y: 30 }).shapes[0].x).toBe(
    def.shapes[0].x + 50,
  );
  expect(JSON.parse(JSON.stringify(next))).toEqual(next);
});
it('moves connection-only selections without moving attached shapes', () => {
  const def = fixture();
  const next = translateSelection(def, new Set(['line', 'curve']), {
    x: -30,
    y: 10,
  });
  expect(next.shapes).toEqual(def.shapes);
  expect(next.connections.map((c) => c.start)).toEqual([
    { x: -30, y: 310 },
    { x: -30, y: 510 },
  ]);
});
