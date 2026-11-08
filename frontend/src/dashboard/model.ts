import type { Definition, Item, Page } from './types';

export function fits(page: Page, item: Item, items = page.items) {
  const a = item.layout;
  if (a.x < 0 || a.y < 0 || a.w < 2 || a.h < 2 || a.x + a.w > 24) return false;
  if (!page.scroll && (a.y + a.h) * 20 > page.height) return false;
  return items.every(
    (other) => other.id === item.id || !overlaps(a, other.layout),
  );
}
function overlaps(a: Item['layout'], b: Item['layout']) {
  const horizontal = a.x < b.x + b.w && b.x < a.x + a.w;
  const vertical = a.y < b.y + b.h && b.y < a.y + a.h;
  return horizontal && vertical;
}
export function place(page: Page, item: Item): Item | null {
  for (
    let y = 0;
    y <= (page.scroll ? 10000 : Math.floor(page.height / 20));
    y++
  ) {
    for (let x = 0; x <= 24 - item.layout.w; x++) {
      const candidate = { ...item, layout: { ...item.layout, x, y } };
      if (fits(page, candidate)) return candidate;
    }
  }
  return null;
}
export function copyPage(page: Page): Page {
  return {
    ...structuredClone(page),
    id: crypto.randomUUID(),
    title: `${page.title} — copia`,
    items: page.items.map((item) => ({
      ...structuredClone(item),
      id: crypto.randomUUID(),
    })),
  };
}
export function datasetUses(definition: Definition, id: string) {
  return [
    ...definition.pages.flatMap((page) =>
      page.items
        .filter(
          (item) =>
            item.datasetId === id ||
            item.filters.some((f) => f.datasetId === id),
        )
        .map((item) => `${page.title}: ${item.title}`),
    ),
    ...definition.formulas.filter((f) => f.datasetId === id).map((f) => f.name),
    ...[...definition.filters, ...definition.pages.flatMap((p) => p.filters)]
      .filter((f) => f.datasetId === id)
      .map((f) => `Filtro: ${f.column}`),
  ];
}
// Only the active page's analytical state participates in request identity.
export function queryDefinition(
  definition: Definition,
  pageId: string,
): Definition {
  return {
    ...definition,
    pages: definition.pages
      .filter((p) => p.id === pageId)
      .map((page) => ({
        ...page,
        width: 1280,
        height: 720,
        scroll: true,
        title: 'Query',
        items: page.items
          .filter(
            (item) =>
              !['text', 'image', 'separator', 'filter'].includes(item.kind),
          )
          .map((item, index) => ({
            ...item,
            title: '',
            layout: { x: 0, y: index * 2, w: 2, h: 2 },
            color: '#2dd4bf',
            decimals: 2,
            markdown: '',
            assetId: '',
          })),
      })),
  };
}
