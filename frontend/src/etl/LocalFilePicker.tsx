import { useState } from 'react';
import { cancelledPicker, chooseLocalFile } from './localFiles';
import type { Connector } from './types';

export function LocalFilePicker({
  connector,
  values,
  onChange,
  onFile,
}: {
  connector: Connector;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  onFile: (file: FileSystemFileHandle | null) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="etl-field">
      <span>Cartella: {connector.configuration.directory}</span>
      <span>File selezionato: {String(values.path || 'nessuno')}</span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setError('');
          setBusy(true);
          try {
            const { handle, ...source } = await chooseLocalFile(connector);
            onChange({ ...values, ...source });
            onFile(handle);
          } catch (failure) {
            if (!cancelledPicker(failure)) setError(String(failure));
          } finally {
            setBusy(false);
          }
        }}
      >
        Scegli file dal PC
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
