import { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { ChartAsset } from './chartTypes';
import type { TableQuery } from './tableTypes';
import { useTableWindow } from './useTableWindow';

export const ROW_HEIGHT = 32;
export const COLUMN_WIDTH = 190;
export const SEGMENT_ROWS = 250000;

export function useSnapshotGrid(
  notebookId: string,
  asset: ChartAsset,
  query: TableQuery,
) {
  const element = useRef<HTMLDivElement>(null);
  const pivot = query.mode === 'pivot';
  const [counts, setCounts] = useState(initialCounts(asset, pivot));
  const [segment, setSegment] = useState(0);
  const rows = useVirtualizer({
    count: Math.min(SEGMENT_ROWS, Math.max(0, counts.rows - segment)),
    getScrollElement: () => element.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 3,
    paddingStart: ROW_HEIGHT,
  });
  const columns = useVirtualizer({
    horizontal: true,
    count: counts.columns,
    getScrollElement: () => element.current,
    estimateSize: () => COLUMN_WIDTH,
    overscan: 1,
    paddingStart: pivot ? COLUMN_WIDTH : 0,
  });
  const visibleRows = rows.getVirtualItems().slice(0, 200);
  const visibleColumns = columns.getVirtualItems().slice(0, 20);
  const offset = (visibleRows[0]?.index || 0) + segment;
  const columnOffset = visibleColumns[0]?.index || 0;
  const state = useTableWindow(notebookId, asset.id, {
    ...query,
    offset,
    limit: visibleRows.length || 20,
    columnOffset,
    columnLimit: visibleColumns.length || 5,
  });
  const data = state?.value;
  useEffect(() => {
    if (data) setCounts({ rows: data.rowCount, columns: data.columnCount });
  }, [data]);
  function reset() {
    setSegment(0);
    element.current?.scrollTo({ top: 0, left: 0 });
  }
  function jumpTo(row: number) {
    const target = Math.max(0, Math.min(counts.rows - 1, row));
    const base = Math.floor(target / SEGMENT_ROWS) * SEGMENT_ROWS;
    setSegment(base);
    requestAnimationFrame(() =>
      rows.scrollToOffset((target - base) * ROW_HEIGHT),
    );
  }
  return {
    element,
    pivot,
    counts,
    segment,
    rows,
    columns,
    visibleRows,
    visibleColumns,
    offset,
    columnOffset,
    data,
    error: state?.error,
    reset,
    jumpTo,
  };
}

function initialCounts(asset: ChartAsset, pivot: boolean) {
  if (pivot) return { rows: 1, columns: 1 };
  return {
    rows: asset.snapshot.rowCount || 0,
    columns: asset.snapshot.columns?.length || 0,
  };
}
export type SnapshotGridState = ReturnType<typeof useSnapshotGrid>;
