import { useState } from 'react';
import { ChartPlot } from './ChartPlot';
import type { ChartAsset } from './chartTypes';

const display = (value: unknown): string =>
  value === null || value === undefined ? '—' : String(value);

export function LegacyChartView({ asset }: { asset: ChartAsset }) {
  const { chart, snapshot } = asset;
  return (
    <div className="chart-view">
      <h3>{chart.title || 'Grafico'}</h3>
      {snapshot.missing > 0 && (
        <p role="status">Valori mancanti o non finiti: {snapshot.missing}.</p>
      )}
      {chart.kind === 'table' ? (
        <ChartTable
          columns={snapshot.columns || []}
          rows={snapshot.rows || []}
        />
      ) : (
        <ChartPlot asset={asset} />
      )}
    </div>
  );
}

function ChartTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: Record<string, unknown>[];
}) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / 50));
  const current = Math.min(page, pages - 1);
  if (!rows.length) return <p>Nessun valore rappresentabile.</p>;
  return (
    <div className="chart-table nodrag nopan nowheel">
      <div className="chart-table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(current * 50, (current + 1) * 50).map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column}>{display(row[column])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Pagine tabella">
        <button
          type="button"
          disabled={current === 0}
          onClick={() => setPage(current - 1)}
        >
          Precedente
        </button>
        <span>
          {current + 1} / {pages} · {rows.length} righe
        </span>
        <button
          type="button"
          disabled={current + 1 >= pages}
          onClick={() => setPage(current + 1)}
        >
          Successiva
        </button>
      </nav>
    </div>
  );
}
