import { describe, expect, it } from 'vitest';
import { reorder } from './canvasGeometry';
import { fits } from './model';
import { newItem, newPage } from './types';

const tile = (id: string, y: number, h = 10, x = 0) => ({
  ...newItem('bar', 'dataset'),
  id,
  layout: { x, y, w: 8, h },
});
describe('insertion geometry', () => {
  it('inserts above and below a target and reuses the vacated slot', () => {
    const page = {
      ...newPage(),
      height: 600,
      items: [tile('a', 0), tile('b', 10), tile('c', 20)],
    };
    const below = reorder(page, 'a', { x: 0, y: 15 }, { x: 4, y: 16 });
    expect(below?.items.map((i) => i.layout.y)).toEqual([10, 0, 20]);
    const above = reorder(page, 'c', { x: 0, y: 1 }, { x: 4, y: 1 });
    expect(above?.items.map((i) => i.layout.y)).toEqual([10, 20, 0]);
    expect(below?.items.every((i) => fits(below, i))).toBe(true);
  });
  it('preserves widths and unrelated horizontal positions with unequal heights', () => {
    const page = {
      ...newPage(),
      items: [tile('a', 0, 6), tile('b', 6, 12), tile('side', 3, 8, 12)],
    };
    const next = reorder(page, 'b', { x: 0, y: 0 }, { x: 4, y: 1 })!;
    expect(next.items[0].layout).toEqual({ x: 0, y: 12, w: 8, h: 6 });
    expect(next.items[2]).toEqual(page.items[2]);
    expect(next.items.every((i) => fits(next, i))).toBe(true);
    expect(page.items[0].layout.y).toBe(0);
  });
  it('rejects a full fixed page and extends a scrolling page', () => {
    const page = {
      ...newPage(),
      height: 200,
      items: [tile('a', 0), tile('b', 0, 10, 8)],
    };
    expect(reorder(page, 'b', { x: 0, y: 0 }, { x: 4, y: 1 })).toBeNull();
    const next = reorder(
      { ...page, scroll: true },
      'b',
      { x: 0, y: 0 },
      { x: 4, y: 1 },
    )!;
    expect(next.items.every((i) => fits(next, i))).toBe(true);
    expect(Math.max(...next.items.map((i) => i.layout.y + i.layout.h))).toBe(
      20,
    );
  });
});

it('maps viewport pointers through display scaling and scrolling without changing coordinates', async () => {
  const { canvasPoint } = await import('./canvasGeometry');
  const page = newPage();
  expect(
    canvasPoint({ left: 40, top: -100, width: 640, height: 360 }, page, {
      x: 200,
      y: 0,
    }),
  ).toEqual({ x: 6, y: 10 });
  expect(
    canvasPoint({ left: 40, top: -100, width: 640, height: 360 }, page, {
      x: 700,
      y: 0,
    }),
  ).toBeNull();
});
