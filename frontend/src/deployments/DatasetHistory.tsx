import { formatTimestamp } from '../components/formatTimestamp';
import { DatasetTable } from '../etl/DatasetTable';
import { useEffect, useState } from 'react';
import { api, post } from '../api';
import type { DatasetVersion, ProjectDataset } from '../etl/types';
import { ScheduleEditor } from './ScheduleEditor';
import { useSnapshotLease } from './useSnapshotLease';

interface Version extends DatasetVersion {
  protections: string[];
}
export function DatasetHistory({ dataset }: { dataset: ProjectDataset }) {
  const [enabled, setEnabled] = useState(dataset.versioningEnabled ?? true);
  const [confirm, setConfirm] = useState(false);
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<{ total: number; items: Version[] }>({
    total: 0,
    items: [],
  });
  const [preview, setPreview] = useState<DatasetVersion | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const leaseError = useSnapshotLease(
    preview ? [preview.id] : [],
    previewRevision,
  );
  useHistory(dataset, offset, setHistory, setError);
  async function versioning(value: boolean) {
    setBusy(true);
    setError('');
    try {
      await api(`/project-datasets/${dataset.id}/versioning`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: value, confirmHistoryRemoval: !value }),
      });
      setEnabled(value);
      setConfirm(false);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3">
      <ScheduleEditor resourceId={dataset.id} />
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void post(`/resources/${dataset.id}/executions/refresh`, {
            requestId: crypto.randomUUID(),
          })
            .catch((failure) => setError(String(failure)))
            .finally(() => setBusy(false));
        }}
      >
        Aggiorna con dipendenze
      </button>
      <label className="block">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => {
            if (e.target.checked) void versioning(true);
            else setConfirm(true);
          }}
        />{' '}
        Conserva tutte le versioni
      </label>
      {confirm && (
        <div>
          <p>
            Disattivare lo storico rende eliminabili le versioni non protette.
            Le versioni necessarie al ML e alle sessioni aperte saranno
            conservate.
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => void versioning(false)}
          >
            Conferma disattivazione
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirm(false)}
          >
            Annulla
          </button>
        </div>
      )}
      {(error || leaseError) && <p role="alert">{error || leaseError}</p>}
      <details>
        <summary>Versioni ({history.total})</summary>
        <ul>
          {history.items.map((version) => (
            <li key={version.id}>
              <button
                type="button"
                onClick={() => {
                  void api<DatasetVersion>(
                    `/datasets/${version.id}?protect=true`,
                  )
                    .then((value) => {
                      setPreview(value);
                      setPreviewRevision((revision) => revision + 1);
                    })
                    .catch((failure) => setError(String(failure)));
                }}
              >
                {formatTimestamp(version.createdAt)} · {version.rows} righe
              </button>
              <p>{version.protections.join(' · ')}</p>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={!offset}
          onClick={() => setOffset(Math.max(0, offset - 20))}
        >
          Precedenti
        </button>
        <button
          type="button"
          disabled={offset + 20 >= history.total}
          onClick={() => setOffset(offset + 20)}
        >
          Successive
        </button>
      </details>
      {preview && (
        <div className="dataset-preview-scroll">
          <h4>Anteprima storica (prime 20 righe)</h4>
          <DatasetTable version={preview} />
          <pre>{JSON.stringify(preview.provenance, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}

function useHistory(
  dataset: ProjectDataset,
  offset: number,
  setHistory: (value: { total: number; items: Version[] }) => void,
  setError: (message: string) => void,
) {
  useEffect(() => {
    let alive = true;
    void api<{ total: number; items: Version[] }>(
      `/project-datasets/${dataset.id}/history?offset=${offset}`,
    )
      .then((value) => {
        if (alive) setHistory(value);
      })
      .catch((failure) => {
        if (alive) setError(String(failure));
      });
    return () => {
      alive = false;
    };
  }, [dataset.id, dataset.currentVersionId, offset, setHistory, setError]);
}
