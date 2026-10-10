import { api } from '../api';
import { useState, useEffect } from 'react';
import { Catalog, Experiment, NativeTable } from '../types/empiric';
import { sortedRows } from './nativeResults';
import { ResultTableHead } from './ResultTableHead';
import { ResultTableRow } from './ResultTableRow';

export function NativeResultsTable({
  table,
  metrics,
  experiments = [],
  query = '',
  onInspect,
}: {
  table: NativeTable;
  metrics: string[];
  experiments?: Experiment[];
  query?: string;
  onInspect?: (experiment: Experiment) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    let active = true;
    api<Catalog>('/catalogs')
      .then((value) => {
        if (active) setCatalog(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const [selection, setSort] = useState<{
    field: string;
    ascending: boolean;
  } | null>(null);
  const sort = selection || {
    field: metrics.length > 1 ? 'cv_mean_score_1' : 'cv_mean_score',
    ascending:
      catalog?.metrics.find((metric) => metric.name === metrics[0])?.minimize ??
      false,
  };
  const rows = sortedRows(table, sort.field, sort.ascending)
    .map((row) => ({
      row,
      experiment: experiments.find(
        (e) => e.nativeExperimentId === row.experiment_id,
      ),
    }))
    .filter(({ row, experiment }) =>
      [row.name, row.description, experiment?.modelAlgorithm]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    );
  if (!rows.length)
    return (
      <p className="empty-results" role="status">
        {query
          ? 'Nessun esperimento corrisponde alla ricerca.'
          : 'Nessun risultato disponibile. Avvia il primo esperimento.'}
      </p>
    );
  return (
    <div className="table-scroll" tabIndex={0} aria-label="Scorri la tabella">
      <table
        className="native-table"
        aria-label={
          onInspect ? 'Risultati degli esperimenti' : 'Risultati dei fold'
        }
      >
        <ResultTableHead
          columns={table.columns}
          metrics={metrics}
          sort={sort}
          onSort={setSort}
        />
        <tbody>
          {rows.map(({ row, experiment }) => (
            <ResultTableRow
              key={`${row.experiment_id}:${row.fold_number}`}
              columns={table.columns}
              row={row}
              onOpen={
                onInspect && experiment
                  ? () => onInspect(experiment)
                  : undefined
              }
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
