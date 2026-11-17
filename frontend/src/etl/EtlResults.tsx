import { LoaderCircle } from 'lucide-react';
import { DataPreviewTable } from '../components/DataPreviewTable';
import { nodeDisplayName } from './etlGraphHelpers';
import type { EtlNode, EtlPreview } from './types';

export function EtlResults({
  preview,
  loading = false,
  error = '',
  stale,
  nodes = [],
  previewNodeId,
}: {
  loading?: boolean;
  error?: string;
  preview: EtlPreview | undefined;
  stale: boolean;
  nodes?: EtlNode[];
  previewNodeId?: string;
}) {
  const previewNode = nodes.find((item) => item.id === previewNodeId);
  const disconnectedLabels = (preview?.disconnected || []).map((id) =>
    nodeDisplayName(
      nodes.find((item) => item.id === id),
      'Nodo escluso',
    ),
  );

  return (
    <section className="etl-results">
      <div className="etl-results-header">
        <div>
          <h2>
            Anteprima dati
            {previewNode ? ` (${nodeDisplayName(previewNode)})` : ''}
          </h2>
        </div>
        {preview && (
          <span className="etl-results-meta">
            {preview.rows.length} righe di {preview.columns.length} colonne
          </span>
        )}
      </div>
      {loading && (
        <p role="status">
          <LoaderCircle className="status-spinner" aria-hidden="true" />{' '}
          Caricamento dati in corso…
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {stale && (
        <p role="status">
          Anteprima obsoleta: eseguila di nuovo per vedere le modifiche.
        </p>
      )}
      {!preview && !loading && (
        <p>Seleziona un nodo sul canvas e premi Anteprima.</p>
      )}
      {!!disconnectedLabels.length && (
        <p>Nodi esclusi dall’anteprima: {disconnectedLabels.join(', ')}</p>
      )}
      {preview && (
        <div className="table-scroll">
          <DataPreviewTable
            columns={preview.columns}
            rows={preview.rows}
            label="Anteprima ETL"
          />
          {preview.rows.length === 0 && <p>Schema valido, nessuna riga.</p>}
        </div>
      )}
    </section>
  );
}
