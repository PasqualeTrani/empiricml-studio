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
  bestExperimentId,
  onSelect,
}: {
  table: NativeTable;
  metrics: string[];
  experiments?: Experiment[];
  query?: string;
  compact?: boolean;
  defaultSort?: TableSort;
  onInspect?: (experiment: Experiment) => void;
  bestExperimentId?: string | null;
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
  const complete = displayed.rows.filter((row) =>
    isCompleteRow(experiments, row),
  );
  const bestByColumn = bestScores(
    { ...displayed, rows: complete },
    metrics,
    minimizeFlags,
  );
  const rows = displayRows(displayed, sort, experiments, query);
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
              isBestExperiment={
                !!experiment && experiment.id === bestExperimentId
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
      onSelect && !['queued', 'running'].includes(experiment.status)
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

function isCompleteRow(
  experiments: Experiment[],
  row: Record<string, NativeValue>,
) {
  return (
    row.is_completed !== false &&
    findExperiment(experiments, row)?.status !== 'stopped'
  );
}

function activeRank(experiment?: Experiment) {
  if (experiment?.status === 'running') return 0;
  return experiment?.status === 'queued' ? 1 : 2;
}

function displayRows(
  table: NativeTable,
  sort: TableSort,
  experiments: Experiment[],
  query: string,
) {
  return sortedRows(table, sort.field, sort.ascending)
    .map((row) => ({ row, experiment: findExperiment(experiments, row) }))
    .sort((a, b) => {
      const difference = activeRank(a.experiment) - activeRank(b.experiment);
      if (difference) return difference;
      return activeRank(a.experiment) < 2
        ? (b.experiment?.createdAt || '').localeCompare(
            a.experiment?.createdAt || '',
          )
        : 0;
    })
    .filter(({ row, experiment }) =>
      [row.name, row.description, experiment?.modelAlgorithm]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    );
}
