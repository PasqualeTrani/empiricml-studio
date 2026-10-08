import { Column, NativeValue } from '../types/empiric';
import { formatValue, numeric } from './nativeResults';

export function ResultTableRow({
  columns,
  row,
  onOpen,
}: {
  columns: Column[];
  row: Record<string, NativeValue>;
  onOpen?: () => void;
}) {
  return (
    <tr
      tabIndex={onOpen ? 0 : undefined}
      onClick={onOpen}
      aria-label={onOpen ? `Dettagli esperimento ${row.name}` : undefined}
      onKeyDown={(event) => {
        if (onOpen && ['Enter', ' '].includes(event.key)) {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      {columns.map((column) => (
        <td
          key={column.name}
          className={`${numeric(column) ? 'numeric' : ''} ${column.name.startsWith('cv_mean_score') ? 'score-value' : ''}`}
        >
          {formatValue(row[column.name], column)}
        </td>
      ))}
    </tr>
  );
}
