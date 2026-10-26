import { useState } from 'react';
import type { Column } from '../types/empiric';

export function ColumnPicker({
  value,
  columns,
  onChange,
  label = 'Colonna',
  id,
}: {
  value: string;
  columns: Column[];
  onChange: (value: string) => void;
  label?: string;
  id?: string;
}) {
  const [query, setQuery] = useState('');
  const available = columns.some((column) => column.name === value);
  return (
    <div className="etl-column-picker">
      <input
        type="search"
        aria-label={`Cerca ${label}`}
        placeholder="Cerca colonne…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <select
        id={id}
        aria-label={label}
        value={value}
        aria-invalid={!!value && !available}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Seleziona colonna</option>
        {!!value && !available && (
          <option value={value}>{value} · Non disponibile</option>
        )}
        {columns
          .filter(
            (column) =>
              column.name === value ||
              column.name.toLowerCase().includes(query.toLowerCase()),
          )
          .map((column) => (
            <option key={column.name} value={column.name}>
              {column.name}
            </option>
          ))}
      </select>
    </div>
  );
}
