import { useEffect, useState } from 'react';
import { api } from '../api';
import { Catalog, Column } from '../types/empiric';
import { TableSort } from '../components/ResultTableHead';

export function useResultSort(columns: Column[], metrics: string[]) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [selection, setSort] = useState<TableSort | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<Catalog>('/catalogs', { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setCatalog(value);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const visible =
    selection && columns.some(({ name }) => name === selection.field);
  useEffect(() => {
    if (selection && !visible) setSort(null);
  }, [selection, visible]);
  const sort = visible
    ? selection
    : {
        field: metrics.length > 1 ? 'cv_mean_score_1' : 'cv_mean_score',
        ascending:
          catalog?.metrics.find((metric) => metric.name === metrics[0])
            ?.minimize ?? false,
      };
  return { sort, setSort };
}
