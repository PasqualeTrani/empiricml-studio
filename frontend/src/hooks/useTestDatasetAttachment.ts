import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Laboratory } from '../types/empiric';

export function useTestDatasetAttachment(
  laboratoryId: string,
  onAttached: (lab: Laboratory) => void,
) {
  const [readMode, setReadMode] = useState<'latest' | 'all'>('latest');
  const [datasetId, setDatasetId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const locked = busy;

  async function attach() {
    if (!datasetId || locked) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError('');
    try {
      const saved = await api<Laboratory>(
        `/laboratories/${laboratoryId}/test-dataset`,
        {
          method: 'PUT',
          signal: request.signal,
          body: JSON.stringify({
            datasetId,
            readMode,
          }),
        },
      );
      if (!request.signal.aborted) onAttached(saved);
    } catch (failure) {
      if (!request.signal.aborted) setError(String(failure));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return {
    readMode,
    setReadMode,
    datasetId,
    setDatasetId,
    error,
    busy,
    locked,
    attach,
  };
}
