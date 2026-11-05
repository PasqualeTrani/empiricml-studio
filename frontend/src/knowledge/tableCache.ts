import type { TableWindow } from './tableTypes';

const MAX_BYTES = 16 * 1024 * 1024;
const MAX_WINDOWS = 5;
type Entry = { assetId: string; bytes: number; value: TableWindow };
const notebooks = new Map<string, Map<string, Entry>>();
const users = new Map<string, number>();

export function retainTableCache(notebookId: string) {
  users.set(notebookId, (users.get(notebookId) || 0) + 1);
  return () => {
    const count = (users.get(notebookId) || 1) - 1;
    if (count) users.set(notebookId, count);
    else {
      users.delete(notebookId);
      notebooks.delete(notebookId);
    }
  };
}
export function cachedWindow(notebookId: string, key: string) {
  const cache = notebooks.get(notebookId);
  const entry = cache?.get(key);
  if (cache && entry) {
    cache.delete(key);
    cache.set(key, entry);
  }
  return entry?.value;
}
export function cacheWindow(
  notebookId: string,
  assetId: string,
  key: string,
  value: TableWindow,
) {
  const cache = notebooks.get(notebookId) || new Map<string, Entry>();
  notebooks.set(notebookId, cache);
  cache.delete(key);
  const bytes = JSON.stringify(value).length * 2 + value.rows.length * 128;
  if (bytes > MAX_BYTES) return;
  cache.set(key, { assetId, bytes, value });
  let total = [...cache.values()].reduce((sum, entry) => sum + entry.bytes, 0);
  let windows = [...cache.values()].filter(
    (entry) => entry.assetId === assetId,
  ).length;
  for (const [oldKey, entry] of cache) {
    if (
      total > MAX_BYTES ||
      (windows > MAX_WINDOWS && entry.assetId === assetId)
    ) {
      total -= entry.bytes;
      if (entry.assetId === assetId) windows--;
      cache.delete(oldKey);
    }
  }
}
export function tableCacheUsage(notebookId: string) {
  const entries = [...(notebooks.get(notebookId)?.values() || [])];
  return {
    windows: entries.length,
    bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
  };
}
