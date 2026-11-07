import { useEffect, useState } from 'react';
import { api } from '../api';
import { queryDefinition } from './model';
import type { Definition, Filter, Results, Selection } from './types';

export interface QueryRequest {
  id: string;
  definition: Definition;
  pageId: string;
  versions: Record<string, string>;
  selections: Selection[];
  filters: Filter[];
  detailId?: string;
  offset?: number;
}
export function useQueries({
  id,
  definition,
  pageId,
  versions,
  selections,
  filters,
  detailId = '',
  offset = 0,
}: QueryRequest) {
  const [results, setResults] = useState<Results>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const signature = JSON.stringify({
    definition: queryDefinition(definition, pageId),
    pageId,
    versions: Object.fromEntries(
      definition.datasetIds.map((key) => [key, versions[key]]),
    ),
    selections,
    filters,
    detailId,
    offset,
  });
  useEffect(() => {
    const controller = new AbortController();
    const body = JSON.parse(signature);
    if (Object.keys(body.versions).length !== body.definition.datasetIds.length)
      return;
    const timer = setTimeout(
      () =>
        void performQuery(
          { id, signature, controller },
          { setLoading, setError, setResults },
        ),
      250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, signature]);
  return { results, loading, error };
}

async function performQuery(
  {
    id,
    signature,
    controller,
  }: { id: string; signature: string; controller: AbortController },
  {
    setLoading,
    setError,
    setResults,
  }: {
    setLoading: (value: boolean) => void;
    setError: (error: string) => void;
    setResults: (results: Results) => void;
  },
) {
  setLoading(true);
  setError('');
  try {
    const next = await api<Results>(`/dashboards/${id}/query`, {
      method: 'POST',
      body: signature,
      signal: controller.signal,
    });
    if (!controller.signal.aborted) setResults(next);
  } catch (failure) {
    if (!controller.signal.aborted) setError(String(failure));
  } finally {
    if (!controller.signal.aborted) setLoading(false);
  }
}
