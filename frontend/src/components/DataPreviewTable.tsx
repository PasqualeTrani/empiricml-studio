import type { Column } from '../types/empiric';
export function DataPreviewTable({
  columns,
  rows,
  label,
}: {
  columns: Column[];
  rows: Record<string, unknown>[];
  label: string;
}) {
  return (
    <table className="native-table" aria-label={label}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.name}>
              {c.name}
              <small>{c.type}</small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {columns.map((c) => (
              <td key={c.name}>{String(row[c.name] ?? '—')}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
