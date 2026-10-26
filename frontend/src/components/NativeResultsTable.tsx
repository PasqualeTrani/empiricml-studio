import { useResultSort } from '../hooks/useResultSort';
import { Experiment, NativeTable, NativeValue } from '../types/empiric';
import { experimentResults } from './experimentResults';
import { bestScores, sortedRows } from './nativeResults';
import { ResultTableHead, TableSort } from './ResultTableHead';
import { ResultTableRow } from './ResultTableRow';

export function NativeResultsTable({
  table,
  metrics,
  experiments = [],
  query = '',
  compact = false,
  defaultSort,
  onInspect,
  selectedExperimentId,
  onSelect,
}: {
  table: NativeTable;
  metrics: string[];
  experiments?: Experiment[];
  query?: string;
  compact?: boolean;
  defaultSort?: TableSort;
  onInspect?: (experiment: Experiment) => void;
  selectedExperimentId?: string;
  onSelect?: (experiment: Experiment) => void;
}) {
  const displayed =
    !!onInspect ||
    table.columns.some(({ name }) => name.startsWith('cv_mean_score'))
      ? experimentResults(table, metrics, experiments, compact)
      : table;
  const { sort, setSort, minimizeFlags } = useResultSort(
    displayed.columns,
    metrics,
    defaultSort,
  );
  const bestByColumn = bestScores(displayed, metrics, minimizeFlags);
  const rows = sortedRows(displayed, sort.field, sort.ascending)
    .map((row) => ({
      row,
      experiment: findExperiment(experiments, row),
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
          columns={displayed.columns}
          metrics={metrics}
          sort={sort}
          onSort={setSort}
          selectable={!!onSelect}
        />
        <tbody>
          {rows.map(({ row, experiment }) => (
            <ResultTableRow
              key={
                experiment && onInspect
                  ? experiment.id
                  : `${row.experiment_id}:${row.fold_number}`
              }
              status={onInspect ? experiment?.status : undefined}
              provenance={
                experiment?.status === 'completed'
                  ? experiment.selection
                  : undefined
              }
              columns={displayed.columns}
              row={row}
              bestByColumn={bestByColumn}
              selectable={!!onSelect}
              selected={!!experiment && experiment.id === selectedExperimentId}
              {...experimentRowActions(experiment, onInspect, onSelect)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function experimentRowActions(
  experiment: Experiment | undefined,
  onInspect?: (experiment: Experiment) => void,
  onSelect?: (experiment: Experiment) => void,
) {
  if (!experiment) return {};
  return {
    onSelect:
      onSelect && experiment.status === 'completed'
        ? () => onSelect(experiment)
        : undefined,
    onOpen:
      onInspect && !['queued', 'running'].includes(experiment.status)
        ? () => onInspect(experiment)
        : undefined,
  };
}

function findExperiment(
  experiments: Experiment[],
  row: Record<string, NativeValue>,
) {
  return experiments.find((experiment) =>
    row._experimentUuid
      ? experiment.id === row._experimentUuid
      : experiment.nativeExperimentId != null &&
        experiment.nativeExperimentId === row.experiment_id,
  );
}
