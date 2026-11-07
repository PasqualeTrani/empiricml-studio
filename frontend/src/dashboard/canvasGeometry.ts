import type { KeyboardEvent } from 'react';
import type { Layout } from 'react-grid-layout';
import { fits } from './model';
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
    onItemChange: (item: Item) => void;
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
  if (fits(context.page, next)) context.onItemChange(next);
}
