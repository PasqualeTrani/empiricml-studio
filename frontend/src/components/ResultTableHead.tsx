import { ArrowUpDown } from 'lucide-react';
import { Column } from '../types/empiric';
import { columnLabel, metricGroup, numeric } from './nativeResults';

export interface TableSort {
  field: string;
  ascending: boolean;
}
function columnGroups(columns: Column[], metrics: string[]) {
  const groups: { label: string; count: number }[] = [];
  for (const column of columns) {
    const label = metricGroup(column.name, metrics);
    const last = groups.at(-1);
    if (last?.label === label) last.count++;
    else groups.push({ label, count: 1 });
  }
  return groups;
}
function sortDirection(column: Column, sort: TableSort) {
  if (column.name !== sort.field) return 'none';
  return sort.ascending ? 'ascending' : 'descending';
}
export function ResultTableHead({
  columns,
  metrics,
  sort,
  onSort,
  selectable = false,
}: {
  columns: Column[];
  metrics: string[];
  sort: TableSort;
  onSort: (sort: TableSort) => void;
  selectable?: boolean;
}) {
  return (
    <thead>
      {metrics.length > 1 && (
        <tr>
          {selectable && (
            <th scope="col" rowSpan={2}>
              <span className="sr-only">Seleziona esperimento</span>
            </th>
          )}
          {columnGroups(columns, metrics).map((group, index) => (
            <th
              key={index}
              scope="colgroup"
              colSpan={group.count}
              className="metric-group"
            >
              {group.label}
            </th>
          ))}
        </tr>
      )}
      <tr>
        {selectable && metrics.length <= 1 && (
          <th scope="col">
            <span className="sr-only">Seleziona esperimento</span>
          </th>
        )}
        {columns.map((column) => (
          <th
            key={column.name}
            scope="col"
            className={numeric(column) ? 'numeric' : ''}
            aria-sort={sortDirection(column, sort)}
          >
            <button
              aria-label={`${columnLabel(column.name)} ${metricGroup(column.name, metrics)}`.trim()}
              onClick={() =>
                onSort({
                  field: column.name,
                  ascending:
                    sort.field === column.name ? !sort.ascending : true,
                })
              }
            >
              {columnLabel(column.name)}
              <ArrowUpDown size={12} aria-hidden="true" />
            </button>
          </th>
        ))}
      </tr>
    </thead>
  );
}
