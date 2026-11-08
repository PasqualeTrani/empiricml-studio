import type { Dataset } from '../types/empiric';

export function DatasetTable({ version }: { version: Dataset }) {
  return (
    <table>
      <thead>
        <tr>
          {version.columns.map((c) => (
            <th key={c.name}>{c.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {version.preview.map((row, i) => (
          <tr key={i}>
            {version.columns.map((c) => (
              <td key={c.name}>{String(row[c.name] ?? 'null')}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
