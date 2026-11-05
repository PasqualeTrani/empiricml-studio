import type { VirtualItem } from '@tanstack/react-virtual';
import type { TableColumn, TableRow } from './tableTypes';
import {
  COLUMN_WIDTH,
  ROW_HEIGHT,
  type SnapshotGridState,
} from './useSnapshotGrid';

export const displayCell = (value: unknown): string =>
  value == null
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);
export function largeCell(value: unknown): boolean {
  return !!value && typeof value === 'object' && 'largeCell' in value;
}
type Actions = {
  openCell: (row: TableRow, column: TableColumn) => void;
  openGroup: (row: TableRow) => void;
};

export function SnapshotGrid({
  grid,
  label,
  actions,
}: {
  grid: SnapshotGridState;
  label: string;
  actions: Actions;
}) {
  return (
    <div
      ref={grid.element}
      className="snapshot-table-scroll"
      role="grid"
      aria-label={label}
      aria-rowcount={grid.counts.rows + 1}
      aria-colcount={grid.counts.columns + Number(grid.pivot)}
      aria-busy={!grid.data}
    >
      <div
        style={{
          height: grid.rows.getTotalSize(),
          width: grid.columns.getTotalSize(),
          minWidth: '100%',
          position: 'relative',
        }}
      >
        <div
          role="row"
          className="snapshot-table-header"
          style={{ height: ROW_HEIGHT }}
        >
          {grid.pivot && (
            <div
              role="columnheader"
              className="snapshot-group"
              style={{ width: COLUMN_WIDTH }}
            >
              Gruppo
            </div>
          )}
          {grid.visibleColumns.map((column) => (
            <div
              role="columnheader"
              key={column.index}
              className="snapshot-cell"
              style={{
                left: column.start,
                width: column.size,
                height: ROW_HEIGHT,
              }}
            >
              {grid.data?.columns[column.index - grid.columnOffset]?.label ||
                '…'}
            </div>
          ))}
        </div>
        {grid.visibleRows.map((row) => (
          <GridRow key={row.key} grid={grid} item={row} actions={actions} />
        ))}
      </div>
    </div>
  );
}

function GridRow({
  grid,
  item,
  actions,
}: {
  grid: SnapshotGridState;
  item: VirtualItem;
  actions: Actions;
}) {
  const row = grid.data?.rows[item.index + grid.segment - grid.offset];
  return (
    <div
      role="row"
      aria-rowindex={item.index + grid.segment + 2}
      className="snapshot-row"
      style={{ top: item.start, height: item.size, width: '100%' }}
    >
      {grid.pivot && (
        <div
          role="gridcell"
          className="snapshot-group"
          style={{ width: COLUMN_WIDTH }}
        >
          {row?.expandable ? (
            <button type="button" onClick={() => actions.openGroup(row)}>
              {row.label} ▸
            </button>
          ) : (
            row?.label
          )}
        </div>
      )}
      {grid.visibleColumns.map((column) => (
        <GridCell
          key={column.key}
          item={column}
          row={row}
          column={grid.data?.columns[column.index - grid.columnOffset]}
          openCell={actions.openCell}
        />
      ))}
    </div>
  );
}

function GridCell({
  item,
  row,
  column,
  openCell,
}: {
  item: VirtualItem;
  row?: TableRow;
  column?: TableColumn;
  openCell: Actions['openCell'];
}) {
  const value = row && column ? row.values[column.key] : undefined;
  const label = largeCell(value)
    ? 'Valore grande · Apri contenuto completo'
    : displayCell(value);
  return (
    <button
      role="gridcell"
      type="button"
      className="snapshot-cell"
      style={{ left: item.start, width: item.size, height: ROW_HEIGHT }}
      disabled={!row || !column}
      onClick={() => {
        if (row && column) openCell(row, column);
      }}
      title="Apri valore o dettaglio completo"
    >
      {row ? label : '…'}
    </button>
  );
}
