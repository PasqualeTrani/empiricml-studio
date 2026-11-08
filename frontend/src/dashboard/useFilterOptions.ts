import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { enabledVersions } from './versions';
import { api } from '../api';
import type { FilterContextValue } from './FilterItem';
import type { Item, Scalar } from './types';
export function useFilterOptions(
  item: Item,
  context: FilterContextValue,
  search: string,
) {
  const [pagination, setPagination] = useState({ signature: '', offset: 0 });
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<OptionState>({
    values: [],
    hasMore: false,
    error: '',
    loading: true,
  });
  const { definition, pageId, dashboardId, versions } = context;
  // Geometry, other pages and temporary selections do not affect option requests.
  const page = definition.pages.find((p) => p.id === pageId)!;
  const signature = JSON.stringify({
    definition: {
      ...definition,
      pages: [
        {
          ...page,
          width: 1280,
          height: 720,
          scroll: true,
          items: [
            {
              ...item,
              filter: item.filter
                ? { column: item.filter.column, op: item.filter.op }
                : null,
              layout: { x: 0, y: 0, w: 8, h: 10 },
            },
          ],
        },
      ],
    },
    pageId,
    versions: enabledVersions(definition.datasetIds, versions),
    itemId: item.id,
    search,
  });
  const offset = pagination.signature === signature ? pagination.offset : 0;
  const setOffset = (offset: number) => setPagination({ signature, offset });
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({
      ...previous,
      loading: true,
      error: '',
      ...(offset === 0 ? { values: [] } : {}),
    }));
    if (!JSON.parse(signature).versions) return;
    const timer = setTimeout(() => {
      void loadOptions(
        { dashboardId, signature, offset, signal: controller.signal },
        setState,
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dashboardId, signature, offset, retry]);
  return { state, offset, setOffset, retry: () => setRetry((n) => n + 1) };
}

interface OptionState {
  values: Scalar[];
  hasMore: boolean;
  error: string;
  loading: boolean;
}
async function loadOptions(
  {
    dashboardId,
    signature,
    offset,
    signal,
  }: {
    dashboardId: string;
    signature: string;
    offset: number;
    signal: AbortSignal;
  },
  setState: Dispatch<SetStateAction<OptionState>>,
) {
  try {
    const result = await api<{ values: Scalar[]; hasMore: boolean }>(
      `/dashboards/${dashboardId}/filter-values`,
      {
        method: 'POST',
        body: JSON.stringify({ ...JSON.parse(signature), offset }),
        signal,
      },
    );
    if (!signal.aborted)
      setState((previous) => ({
        values: offset ? [...previous.values, ...result.values] : result.values,
        hasMore: result.hasMore,
        error: '',
        loading: false,
      }));
  } catch (error) {
    if (!signal.aborted)
      setState((previous) => ({
        ...previous,
        error: String(error),
        loading: false,
      }));
  }
}
