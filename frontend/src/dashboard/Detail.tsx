import { useRef, useState } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { DataTable } from './Tile';
import { useQueries } from './useQueries';
import type { Definition, Filter, Selection } from './types';

export function Detail({
  id,
  definition,
  pageId,
  versions,
  selections,
  filters,
  detailId,
  onClose,
}: {
  id: string;
  definition: Definition;
  pageId: string;
  versions: Record<string, string>;
  selections: Selection[];
  filters: Filter[];
  detailId: string;
  onClose: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  useModalFocus(true, onClose, button);
  const query = useQueries({
    id,
    definition,
    pageId,
    versions,
    selections,
    filters,
    detailId,
    offset,
  });
  const result = query.results[detailId];
  return (
    <div
      className="dashboard-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Righe di dettaglio"
    >
      <div className="card">
        <header>
          <h2>Righe di dettaglio</h2>
          <button ref={button} onClick={onClose}>
            Chiudi
          </button>
        </header>
        {query.loading && <p role="status">Caricamento…</p>}
        {(query.error || result?.error) && (
          <p role="alert">{query.error || result?.error}</p>
        )}
        {result?.data && <DataTable data={result.data} />}
        <footer>
          <button disabled={!offset} onClick={() => setOffset(offset - 100)}>
            Precedenti
          </button>
          <span>{result?.data?.total || 0} righe</span>
          <button
            disabled={offset + 100 >= (result?.data?.total || 0)}
            onClick={() => setOffset(offset + 100)}
          >
            Successive
          </button>
        </footer>
      </div>
    </div>
  );
}
