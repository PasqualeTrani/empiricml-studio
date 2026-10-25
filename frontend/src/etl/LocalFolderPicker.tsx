import { useState } from 'react';
import {
  cancelledPicker,
  chooseLocalFolder,
  supportsLocalFolders,
} from './localFiles';

export function LocalFolderPicker({
  configuration,
  onChange,
}: {
  configuration: Record<string, string>;
  onChange: (configuration: Record<string, string>) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="etl-field">
      <span>
        Cartella sul tuo PC:{' '}
        {configuration.location === 'browser'
          ? configuration.directory
          : 'nessuna cartella selezionata'}
      </span>
      <button
        type="button"
        disabled={busy || !supportsLocalFolders()}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            onChange(await chooseLocalFolder(configuration));
          } catch (failure) {
            if (!cancelledPicker(failure)) setError(String(failure));
          } finally {
            setBusy(false);
          }
        }}
      >
        Scegli cartella sul PC
      </button>
      {!supportsLocalFolders() && (
        <p role="alert">
          Per selezionare una cartella dal PC usa Chrome o Edge e apri l’app
          tramite HTTPS.
        </p>
      )}
      <p>
        La cartella resta sul tuo PC. Quando crei o aggiorni un Dataset, viene
        trasferito solo il file scelto.
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
