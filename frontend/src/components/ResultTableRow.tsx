import bestIcon from '../assets/best-experiment.svg';
import { ExperimentIndicator } from './ExperimentStatus';
import { Column, Experiment, NativeValue } from '../types/empiric';
import { formatValue, numeric } from './nativeResults';

export function ResultTableRow({
  columns,
  isBestExperiment,
  status,
  row,
  onOpen,
  selectable = false,
  selected = false,
  onSelect,
  provenance,
  bestByColumn,
}: {
  columns: Column[];
  isBestExperiment?: boolean;
  status?: Experiment['status'];
  row: Record<string, NativeValue>;
  onOpen?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  provenance?: Experiment['selection'];
  bestByColumn?: Record<string, number | null>;
}) {
  return (
    <tr
      tabIndex={onOpen ? 0 : undefined}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest('input')) onOpen?.();
      }}
      aria-label={onOpen ? `Dettagli esperimento ${row.name}` : undefined}
      onKeyDown={(event) => {
        if (
          event.target === event.currentTarget &&
          onOpen &&
          ['Enter', ' '].includes(event.key)
        ) {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      {selectable && (
        <td>
          {status && <ExperimentIndicator status={status} />}
          {onSelect && (
            <input
              type="checkbox"
              aria-label={`Seleziona esperimento ${row.name}`}
              checked={selected}
              onChange={onSelect}
              className="h-5 w-5 cursor-pointer accent-[var(--accent-primary)]"
            />
          )}
        </td>
      )}
      {columns.map((column) => {
        const isScore = column.name.startsWith('cv_mean_score');
        const isBest =
          isScore &&
          status !== 'stopped' &&
          row.is_completed !== false &&
          bestByColumn?.[column.name] != null &&
          row[column.name] === bestByColumn[column.name];
        return (
          <td
            key={column.name}
            className={`${numeric(column) ? 'numeric' : ''} ${isScore ? 'score-value' : ''} ${isBest ? 'best-value' : ''}`}
          >
            {column.name === 'experiment_id' && isBestExperiment && (
              <img className="best-medal" src={bestIcon} alt="Best" />
            )}
            {resultValue(row[column.name], column, status)}
            {column.name === 'name' && provenance && (
              <small className="block">
                Origine: {provenance.sourceName} · Passaggio {provenance.step}
              </small>
            )}
          </td>
        );
      })}
    </tr>
  );
}

function resultValue(
  value: NativeValue,
  column: Column,
  status?: Experiment['status'],
) {
  if (
    status &&
    value == null &&
    (status !== 'completed' || column.name === 'experiment_id')
  )
    return '';
  return formatValue(value, column);
}
