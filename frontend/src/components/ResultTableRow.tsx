import { Column, Experiment, NativeValue } from '../types/empiric';
import { formatValue, numeric } from './nativeResults';

export function ResultTableRow({
  columns,
  row,
  onOpen,
  selectable = false,
  selected = false,
  onSelect,
  provenance,
}: {
  columns: Column[];
  row: Record<string, NativeValue>;
  onOpen?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  provenance?: Experiment['selection'];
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
      {columns.map((column) => (
        <td
          key={column.name}
          className={`${numeric(column) ? 'numeric' : ''} ${column.name.startsWith('cv_mean_score') ? 'score-value' : ''}`}
        >
          {formatValue(row[column.name], column)}
          {column.name === 'name' && provenance && (
            <small className="block">
              Origine: {provenance.sourceName} · Passaggio {provenance.step}
            </small>
          )}
        </td>
      ))}
    </tr>
  );
}
