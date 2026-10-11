import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Laboratory } from '../types/empiric';
import { TestDatasetPicker } from './TestDatasetPicker';

export function TestDatasetPanel({ laboratory }: { laboratory: Laboratory }) {
  const [datasetId, setDatasetId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attached, setAttached] = useState<Laboratory>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const current = attached || laboratory;
  if (current.testDatasetId)
    return (
      <section className="results-panel">
        <h2>Test set separato</h2>
        <p>{current.testDatasetName} · Associazione immutabile</p>
      </section>
    );
  return (
    <section className="results-panel">
      <h2>Associa test set</h2>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const request = new AbortController();
          controller.current = request;
          setBusy(true);
          setError('');
          try {
            const saved = await api<Laboratory>(
              `/laboratories/${laboratory.id}/test-dataset`,
              {
                method: 'PUT',
                signal: request.signal,
                body: JSON.stringify({ datasetId }),
              },
            );
            if (!request.signal.aborted) setAttached(saved);
          } catch (failure) {
            if (!request.signal.aborted) setError(String(failure));
          } finally {
            if (!request.signal.aborted) setBusy(false);
          }
        }}
      >
        <TestDatasetPicker
          trainingId={laboratory.datasetId}
          value={datasetId}
          onChange={setDatasetId}
          onUploading={setUploading}
        />
        <button disabled={!datasetId || busy || uploading}>
          Associa test set
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  );
}
