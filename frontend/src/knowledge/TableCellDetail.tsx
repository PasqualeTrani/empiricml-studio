import { useEffect, useRef, useState } from 'react';
import { requestTable } from './useTableWindow';
import { displayCell, largeCell } from './SnapshotGrid';
import type { TableColumn, TableRow } from './tableTypes';

type CellState = { text?: string; download?: string; error?: string };
export function useTableCell(notebookId: string, assetId: string) {
  const request = useRef<AbortController | null>(null);
  const [cell, setCell] = useState<CellState>();
  useEffect(() => () => request.current?.abort(), []);
  function close() {
    request.current?.abort();
    setCell(undefined);
  }
  async function open(row: TableRow, column: TableColumn) {
    request.current?.abort();
    const value = row.values[column.key];
    if (!largeCell(value)) {
      setCell({ text: displayCell(value) });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setCell({});
    try {
      const { jobId } = await requestTable(
        notebookId,
        assetId,
        { mode: 'cell', rowId: row.id!, column: column.key },
        controller.signal,
      );
      if (!controller.signal.aborted)
        setCell({
          download: `/api/v1/diagrams/${notebookId}/queries/${jobId}/cell`,
        });
    } catch (error) {
      if (!controller.signal.aborted) setCell({ error: String(error) });
    }
  }
  return { cell, close, open };
}

export function TableCellDetail({
  value,
  onClose,
}: {
  value: CellState;
  onClose: () => void;
}) {
  return (
    <section className="snapshot-cell-detail" aria-label="Contenuto cella">
      <button type="button" onClick={onClose}>
        Chiudi contenuto
      </button>
      {value.text !== undefined && (
        <>
          <textarea readOnly aria-label="Valore completo" value={value.text} />
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(value.text!)}
          >
            Copia valore
          </button>
        </>
      )}
      {value.download && (
        <a href={value.download} download>
          Scarica contenuto completo
        </a>
      )}
      {value.error && <p role="alert">{value.error}</p>}
      {Object.keys(value).length === 0 && <p>Caricamento…</p>}
    </section>
  );
}
