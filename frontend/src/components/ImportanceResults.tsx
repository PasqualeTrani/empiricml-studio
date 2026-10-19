import { useState } from 'react';
import { ImportanceFeature } from '../types/empiric';
import { ImportanceChart, importanceLabel } from './ImportanceChart';

type Sort = { column: 'feature' | 'mean'; ascending: boolean };
function compareFeatures(
  a: ImportanceFeature,
  b: ImportanceFeature,
  sort: Sort,
) {
  const direction = sort.ascending ? 1 : -1;
  if (sort.column === 'feature')
    return a.feature.localeCompare(b.feature) * direction;
  if (a.mean === null) return b.mean === null ? 0 : 1;
  if (b.mean === null) return -1;
  return (a.mean - b.mean) * direction;
}
function ImportanceRow({ row }: { row: ImportanceFeature }) {
  return (
    <tr>
      <th scope="row">{row.feature}</th>
      <td>{importanceLabel(row.mean)}</td>
      <td>
        {row.finiteFolds} / {row.folds.length}
      </td>
      {row.folds.map((value, index) => (
        <td key={index}>{importanceLabel(value)}</td>
      ))}
    </tr>
  );
}
function ImportanceHeader({
  sort,
  onSort,
  foldCount,
}: {
  sort: Sort;
  onSort: (value: Sort) => void;
  foldCount: number;
}) {
  return (
    <tr>
      {(['feature', 'mean'] as const).map((column) => (
        <th
          key={column}
          scope="col"
          aria-sort={
            sort.column === column
              ? sort.ascending
                ? 'ascending'
                : 'descending'
              : 'none'
          }
        >
          <button
            onClick={() =>
              onSort({
                column,
                ascending:
                  sort.column === column
                    ? !sort.ascending
                    : column === 'feature',
              })
            }
          >
            {column === 'feature' ? 'Feature' : 'Importanza media'}
          </button>
        </th>
      ))}
      <th scope="col">Fold finiti</th>
      {Array.from({ length: foldCount }, (_, index) => (
        <th scope="col" key={index}>
          Fold {index + 1}
        </th>
      ))}
    </tr>
  );
}
export function ImportanceResults({
  features,
}: {
  features: ImportanceFeature[];
}) {
  const [sort, setSort] = useState<Sort>({ column: 'mean', ascending: false });
  const sorted = [...features].sort((a, b) => compareFeatures(a, b, sort));
  return (
    <div className="importance-results">
      <ImportanceChart features={sorted} />
      <div className="analysis-table-scroll">
        <table className="importance-table">
          <caption>Importanza delle feature: media e valori per fold</caption>
          <thead>
            <ImportanceHeader
              sort={sort}
              onSort={setSort}
              foldCount={features[0]?.folds.length ?? 0}
            />
          </thead>
          <tbody>
            {sorted.map((row) => (
              <ImportanceRow key={row.feature} row={row} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
