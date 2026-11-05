import { useState } from 'react';
import type { Column } from '../types/empiric';
import type { TableFilter } from './tableTypes';

export function TableControls({
  columns,
  filters,
  onFilters,
  onSort,
  sortColumns = columns,
}: {
  columns: Column[];
  sortColumns?: (Column & { label?: string })[];
  filters: TableFilter[];
  onFilters: (filters: TableFilter[]) => void;
  onSort: (sort: { column: string; descending: boolean }[]) => void;
}) {
  const [column, setColumn] = useState(columns[0]?.name || '');
  const [operator, setOperator] = useState<TableFilter['operator']>('contains');
  const [value, setValue] = useState('');
  const [sortColumn, setSortColumn] = useState('');
  return (
    <details className="table-controls">
      <summary>Filtri e ordinamento</summary>
      <label>
        Colonna filtro
        <select
          value={column}
          onChange={(event) => setColumn(event.target.value)}
        >
          {columns.map((item) => (
            <option key={item.name}>{item.name}</option>
          ))}
        </select>
      </label>
      <label>
        Condizione
        <select
          value={operator}
          onChange={(event) =>
            setOperator(event.target.value as TableFilter['operator'])
          }
        >
          <option value="contains">Contiene</option>
          <option value="eq">Uguale</option>
          <option value="ne">Diverso</option>
          <option value="gt">Maggiore</option>
          <option value="gte">Maggiore o uguale</option>
          <option value="lt">Minore</option>
          <option value="lte">Minore o uguale</option>
          <option value="isNull">Mancante</option>
        </select>
      </label>
      {operator !== 'isNull' && (
        <label>
          Valore filtro
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
      )}
      <button
        type="button"
        disabled={!column}
        onClick={() =>
          onFilters([
            ...filters,
            { column, operator, value: operator === 'isNull' ? null : value },
          ])
        }
      >
        Applica filtro
      </button>
      {filters.map((filter, index) => (
        <button
          key={index}
          type="button"
          onClick={() => onFilters(filters.filter((_, i) => i !== index))}
        >
          Rimuovi {filter.column} {filter.operator}{' '}
          {String(filter.value ?? '∅')}
        </button>
      ))}
      <label>
        Ordina per
        <select
          value={sortColumn}
          onChange={(event) => {
            setSortColumn(event.target.value);
            onSort(
              event.target.value
                ? [{ column: event.target.value, descending: false }]
                : [],
            );
          }}
        >
          <option value="">Ordine originale</option>
          {sortColumns.map((item) => (
            <option key={item.name} value={item.name}>
              {item.label || item.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!sortColumn}
        onClick={() => onSort([{ column: sortColumn, descending: false }])}
      >
        Crescente
      </button>
      <button
        type="button"
        disabled={!sortColumn}
        onClick={() => onSort([{ column: sortColumn, descending: true }])}
      >
        Decrescente
      </button>
    </details>
  );
}
