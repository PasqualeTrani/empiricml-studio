import { createContext, useContext } from 'react';
import { filterColumns } from './filterValues';
import { compatibleOperators } from './FilterConfiguration';
import { FilterControl } from './FilterControl';
import type { Definition, Filter, Item, Source } from './types';
export interface FilterContextValue {
  dashboardId: string;
  definition: Definition;
  pageId: string;
  versions: Record<string, string>;
  sources: Source[];
  loading?: boolean;
  onChange: (id: string, filter: Filter | null) => void;
  byItem: Record<string, Filter>;
}
export const FilterContext = createContext<FilterContextValue | null>(null);
export function FilterItem({ item }: { item: Item }) {
  const context = useContext(FilterContext)!;
  const columns = filterColumns(
    context.sources.find((s) => s.id === item.datasetId),
    context.definition.formulas,
  );
  const column = columns.find((c) => c.name === item.filter?.column);
  if (!item.filter?.column)
    return <p>Configura dataset e colonna del filtro.</p>;
  if (context.loading) return <p role="status">Caricamento dataset…</p>;
  if (!column)
    return <p role="alert">Colonna non disponibile: {item.filter.column}</p>;
  if (!compatibleOperators(column.type).some(([op]) => op === item.filter?.op))
    return <p role="alert">Operatore non compatibile con la colonna.</p>;
  return (
    <FilterControl
      key={`${item.datasetId}:${item.filter.column}:${item.filter.op}`}
      item={item}
      type={column.type}
      context={context}
    />
  );
}
