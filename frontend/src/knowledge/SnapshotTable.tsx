import { useState } from 'react';
import type { ChartAsset } from './chartTypes';
import type { GroupValue, TableFilter } from './tableTypes';
import { TableControls } from './TableControls';
import { TableNavigation } from './TableNavigation';
import { SnapshotGrid, displayCell } from './SnapshotGrid';
import { useSnapshotGrid } from './useSnapshotGrid';
import { TableCellDetail, useTableCell } from './TableCellDetail';

type Detail = {
  path: GroupValue[];
  columnPath: GroupValue[] | null;
  filters: TableFilter[];
};
export default function SnapshotTable({
  notebookId,
  asset,
  detail,
}: {
  notebookId: string;
  asset: ChartAsset;
  detail?: Detail;
}) {
  const pivot = asset.snapshot.type === 'pivot' && !detail;
  const [path, setPath] = useState<GroupValue[]>([]);
  const [filters, setFilters] = useState<TableFilter[]>(detail?.filters || []);
  const [sort, setSort] = useState<{ column: string; descending: boolean }[]>(
    [],
  );
  const [drill, setDrill] = useState<Detail>();
  const grid = useSnapshotGrid(notebookId, asset, {
    mode: pivot ? 'pivot' : 'rows',
    filters,
    sort,
    path: detail?.path || path,
    columnPath: detail?.columnPath,
  });
  const cell = useTableCell(notebookId, asset.id);
  return (
    <div
      className="snapshot-table nodrag nopan nowheel"
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <TableControls
        columns={asset.snapshot.schema || []}
        sortColumns={
          pivot
            ? pivotSortColumns(asset, path.length, grid.data?.columns)
            : undefined
        }
        filters={filters}
        onFilters={(next) => {
          grid.reset();
          setFilters(next);
        }}
        onSort={(next) => {
          grid.reset();
          setSort(next);
        }}
      />
      {pivot && (
        <nav aria-label="Gruppi pivot">
          <button
            type="button"
            disabled={!path.length}
            onClick={() => {
              grid.reset();
              setPath(path.slice(0, -1));
            }}
          >
            Chiudi gruppo
          </button>
          <span>{path.map(displayCell).join(' / ') || 'Tutti i gruppi'}</span>
        </nav>
      )}
      {grid.error && <p role="alert">{grid.error}</p>}
      <SnapshotGrid
        grid={grid}
        label={detail ? 'Righe di dettaglio ETL' : asset.chart.title}
        actions={{
          openGroup: (row) => {
            grid.reset();
            setPath(row.path || []);
          },
          openCell: (row, column) => {
            if (pivot)
              setDrill({
                path: row.path || [],
                columnPath: column.path || null,
                filters,
              });
            else void cell.open(row, column);
          },
        }}
      />
      {grid.data?.totals && (
        <details>
          <summary>Totali sui dati filtrati</summary>
          {grid.data.columns.map((column) => (
            <p key={column.key}>
              {column.label}: {displayCell(grid.data?.totals?.[column.key])}
            </p>
          ))}
        </details>
      )}
      <TableNavigation grid={grid} />
      {cell.cell && <TableCellDetail value={cell.cell} onClose={cell.close} />}
      {drill && (
        <section className="pivot-detail" aria-label="Dettaglio pivot">
          <button type="button" onClick={() => setDrill(undefined)}>
            Chiudi dettaglio
          </button>
          <p>
            Righe dell’output ETL salvato; le aggregazioni ETL precedenti non
            sono reversibili.
          </p>
          <SnapshotTable notebookId={notebookId} asset={asset} detail={drill} />
        </section>
      )}
    </div>
  );
}

function pivotSortColumns(
  asset: ChartAsset,
  depth: number,
  columns: { key: string; label: string }[] = [],
) {
  const dimensions = (asset.snapshot.rowDimensions || []).slice(0, depth + 1);
  return [
    ...dimensions.map((name) => ({ name, type: 'String' })),
    ...columns.map((column) => ({
      name: column.key,
      type: 'Float64',
      label: column.label,
    })),
  ];
}
