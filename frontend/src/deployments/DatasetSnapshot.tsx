import { useEffect, useState } from 'react';
import { DatasetTable } from '../etl/DatasetTable';
import type { ProjectDataset } from '../etl/types';
import { useSnapshotLease } from './useSnapshotLease';

export function DatasetSnapshot({ initial }: { initial?: ProjectDataset }) {
  const [version, setVersion] = useState(initial?.currentVersion);
  const [revision, setRevision] = useState(0);
  const protectionError = useSnapshotLease(
    version ? [version.id] : [],
    revision,
  );
  useEffect(() => {
    if (!version && initial?.currentVersion) setVersion(initial.currentVersion);
  }, [initial?.currentVersion, version]);
  if (!initial) return null;
  const stale = initial.currentVersionId !== version?.id;
  return (
    <div className="pt-4 border-t border-ink-700 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200">
          Anteprima (prime 20 righe)
        </h3>
        {version && (
          <span className="text-xs text-slate-400">
            {version.rows} righe · {version.columns.length} colonne
          </span>
        )}
      </div>
      {(stale || protectionError) && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setVersion(initial.currentVersion);
            setRevision((value) => value + 1);
          }}
        >
          Aggiorna anteprima alla versione corrente
        </button>
      )}
      {protectionError && <p role="alert">{protectionError}</p>}
      {version ? (
        <div className="dataset-preview-scroll">
          <DatasetTable version={version} />
        </div>
      ) : (
        <p className="text-xs text-slate-500">Nessuna versione pronta.</p>
      )}
    </div>
  );
}
