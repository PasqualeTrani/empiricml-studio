import { fits } from './model';
import type { Item, Page } from './types';
import type { Point } from './canvasGeometry';
const sharesColumns = (a: Item['layout'], b: Item['layout']) =>
  a.x < b.x + b.w && b.x < a.x + a.w;

// Always derive a preview from the gesture's original page, never a previous preview.
export function reorder(
  page: Page,
  id: string,
  position: Point,
  pointer: Point,
): Page | null {
  const original = page.items.find((item) => item.id === id);
  if (!original) return null;
  const moving = { ...original, layout: { ...original.layout, ...position } };
  const target = page.items.find(
    (item) => item.id !== id && contains(item.layout, pointer),
  );
  if (!target && fits(page, moving)) {
    return {
      ...page,
      items: page.items.map((item) => (item.id === id ? moving : item)),
    };
  }
  const { ordered, desired, slot } = insertionSlot(
    page,
    moving,
    target,
    pointer,
  );
  // Close the original gap only for items crossed while moving downward in its lane.
  const candidates = closeGap(ordered, original, desired);
  const released =
    target &&
    desired > original.layout.y &&
    sharesColumns(original.layout, moving.layout)
      ? original.layout.h
      : 0;
  moving.layout.y = Math.max(0, desired - released);
  candidates.splice(slot, 0, moving);
  const placed = settle(candidates);
  const next = {
    ...page,
    items: page.items.map(
      (item) => placed.find((candidate) => candidate.id === item.id)!,
    ),
  };
  return next.items.every((item) => fits(next, item)) ? next : null;
}

function contains(layout: Item['layout'], point: Point) {
  return (
    point.x >= layout.x &&
    point.x < layout.x + layout.w &&
    point.y >= layout.y &&
    point.y < layout.y + layout.h
  );
}
function closeGap(items: Item[], original: Item, desired: number) {
  const crossed = (item: Item) =>
    desired > original.layout.y &&
    item.layout.y >= original.layout.y + original.layout.h &&
    item.layout.y < desired &&
    sharesColumns(original.layout, item.layout);
  return items.map((item) =>
    crossed(item)
      ? {
          ...item,
          layout: { ...item.layout, y: item.layout.y - original.layout.h },
        }
      : item,
  );
}
function settle(candidates: Item[]) {
  const placed: Item[] = [];
  for (const item of candidates) {
    let y = item.layout.y;
    for (const previous of placed) {
      if (
        sharesColumns(previous.layout, item.layout) &&
        y < previous.layout.y + previous.layout.h &&
        y + item.layout.h > previous.layout.y
      )
        y = previous.layout.y + previous.layout.h;
    }
    placed.push({ ...item, layout: { ...item.layout, y } });
  }
  return placed;
}

function insertionSlot(
  page: Page,
  moving: Item,
  target: Item | undefined,
  pointer: Point,
) {
  const ordered = page.items
    .filter((item) => item.id !== moving.id)
    .sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
  const below = target && pointer.y >= target.layout.y + target.layout.h / 2;
  const index = target
    ? ordered.indexOf(target) + (below ? 1 : 0)
    : ordered.findIndex((item) => item.layout.y >= moving.layout.y);
  const slot = index < 0 ? ordered.length : index;
  const desired = target
    ? target.layout.y + (below ? target.layout.h : 0)
    : moving.layout.y;
  return { ordered, desired, slot };
}
