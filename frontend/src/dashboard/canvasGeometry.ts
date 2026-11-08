import type { KeyboardEvent } from 'react';
import type { Layout } from 'react-grid-layout';
import { fits } from './model';
import { reorder } from './reorder';
export { reorder } from './reorder';
import type { Item, Page } from './types';

export function applyLayout(page: Page, layout: Layout): Page | null {
  const items = page.items.map((item) => {
    const next = layout.find((entry) => entry.i === item.id);
    return next
      ? { ...item, layout: { x: next.x, y: next.y, w: next.w, h: next.h } }
      : item;
  });
  const next = { ...page, items };
  return items.every((item) => fits(next, item)) ? next : null;
}
const offsets: Record<string, number[]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};
export function keyboardLayout(
  event: KeyboardEvent,
  context: {
    editing: boolean;
    page: Page;
    item: Item;
    onChange: (page: Page) => void;
    onError: (error: string) => void;
  },
) {
  if (
    !context.editing ||
    event.target !== event.currentTarget ||
    !event.altKey ||
    !offsets[event.key]
  )
    return;
  event.preventDefault();
  const [dx, dy] = offsets[event.key],
    item = context.item;
  const layout = event.shiftKey
    ? { ...item.layout, w: item.layout.w + dx, h: item.layout.h + dy }
    : { ...item.layout, x: item.layout.x + dx, y: item.layout.y + dy };
  const next = { ...item, layout };
  const pointer = keyboardPointer(context.page, next, dy);
  const result = event.shiftKey
    ? fits(context.page, next)
      ? {
          ...context.page,
          items: context.page.items.map((i) => (i.id === item.id ? next : i)),
        }
      : null
    : reorder(context.page, item.id, layout, pointer);
  if (result) context.onChange(result);
  else context.onError('Spazio insufficiente per lo spostamento.');
}

function keyboardPointer(page: Page, item: Item, dy: number) {
  const layout = item.layout;
  const collision = page.items.find(
    (other) =>
      other.id !== item.id &&
      sharesColumns(layout, other.layout) &&
      layout.y < other.layout.y + other.layout.h &&
      other.layout.y < layout.y + layout.h,
  );
  return collision
    ? {
        x: collision.layout.x + collision.layout.w / 2,
        y: collision.layout.y + (dy > 0 ? 0.75 : 0.25) * collision.layout.h,
      }
    : { x: layout.x + layout.w / 2, y: layout.y };
}

export interface Point {
  x: number;
  y: number;
}
const sharesColumns = (a: Item['layout'], b: Item['layout']) =>
  a.x < b.x + b.w && b.x < a.x + a.w;

export function canvasPoint(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  page: Page,
  client: Point,
): Point | null {
  if (
    client.x < rect.left ||
    client.y < rect.top ||
    client.x >= rect.left + rect.width ||
    client.y >= rect.top + rect.height
  )
    return null;
  const scale = rect.width / page.width;
  return {
    x: (client.x - rect.left) / scale / (page.width / 24),
    y: (client.y - rect.top) / scale / 20,
  };
}
