import { useState } from 'react';
import { Experiment, NativeTable } from '../types/empiric';
import { minimized, sortedRows } from './nativeResults';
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
  const [sort, setSort] = useState({
    field: metrics.length > 1 ? 'cv_mean_score_1' : 'cv_mean_score',
    ascending: minimized.has(metrics[0]),
  });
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
          {rows.map(({ row, experiment }, index) => (
            <ResultTableRow
              key={index}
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
