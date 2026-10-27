import { useEffect, useState } from 'react';
import { api } from '../api';
interface Entry {
  name: string;
  path: string;
  directory: boolean;
}
export function SourceBrowser({
  value,
  files,
  onChange,
}: {
  value: string;
  files: boolean;
  onChange: (path: string) => void;
}) {
  const [path, setPath] = useState('.');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void api<{ entries: Entry[] }>(
      `/source-directories?path=${encodeURIComponent(path)}`,
      { signal: controller.signal },
    )
      .then((result) => {
        setEntries(result.entries);
        setError('');
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      });
    return () => controller.abort();
  }, [path]);
  return (
    <span className="source-browser">
      <span>Selezionato: {value || '—'}</span>
      <span>Cartella: /{path === '.' ? '' : path}</span>
      {path !== '.' && (
        <button
          type="button"
          onClick={() => setPath(path.split('/').slice(0, -1).join('/') || '.')}
        >
          Cartella superiore
        </button>
      )}
      {!files && (
        <button type="button" onClick={() => onChange(path)}>
          Usa questa cartella
        </button>
      )}
      {entries
        .filter((entry) => selectableEntry(entry, files))
        .map((entry) => (
          <button
            key={entry.path}
            type="button"
            onClick={() =>
              entry.directory ? setPath(entry.path) : onChange(entry.path)
            }
          >
            {entry.directory ? '📁 ' : ''}
            {entry.name}
          </button>
        ))}
      {error && <span role="alert">{error}</span>}
    </span>
  );
}

function selectableEntry(entry: Entry, files: boolean) {
  return entry.directory || (files && /\.(sqlite|db)$/.test(entry.name));
}
