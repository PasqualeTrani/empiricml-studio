import { useState } from 'react';
import { api } from '../api';
import type { SourceFile } from './types';

export function SourceUpload({
  projectId,
  onUploaded,
}: {
  projectId: string;
  onUploaded: (file: SourceFile) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div>
      <label>
        Carica file sorgente nel progetto
        <input
          type="file"
          accept=".csv,.parquet,.xls,.xlsx,.sqlite,.db"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            const form = new FormData();
            form.append('file', file);
            setBusy(true);
            setError('');
            try {
              onUploaded(
                await api<SourceFile>(`/projects/${projectId}/source-files`, {
                  method: 'POST',
                  body: form,
                }),
              );
            } catch (failure) {
              setError(String(failure));
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {busy && <p role="status">Caricamento sorgente…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
