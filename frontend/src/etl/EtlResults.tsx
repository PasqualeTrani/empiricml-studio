import { formatTimestamp } from '../components/formatTimestamp';
import { formatEtlError, nodeDisplayName } from './etlGraphHelpers';
import type { EtlJob, EtlNode, EtlPreview } from './types';

export function EtlResults({
  preview,
  stale,
  runs,
  nodes = [],
  previewNodeId,
}: {
  preview: EtlPreview | undefined;
  stale: boolean;
  runs: EtlJob[];
  nodes?: EtlNode[];
  previewNodeId?: string;
}) {
  const latest = runs
    .slice()
    .reverse()
    .find(
      (run) => run.status === 'completed' && run.result && 'id' in run.result,
    );
  const previewNode = nodes.find((item) => item.id === previewNodeId);
  const disconnectedLabels = (preview?.disconnected || []).map((id) =>
    nodeDisplayName(
      nodes.find((item) => item.id === id),
      'Nodo scollegato',
    ),
  );

  return (
    <section className="etl-results">
      {latest?.result && 'id' in latest.result && (
        <p>
          Ultimo dataset riuscito:{' '}
          <a href={`/api/v1/datasets/${latest.result.id}/download`}>
            {latest.result.name}
          </a>{' '}
          · {latest.result.rows} righe
        </p>
      )}
      <div className="etl-results-header">
        <div>
          <h2>
            Anteprima dati · prime cinque righe
            {previewNode ? ` (${nodeDisplayName(previewNode)})` : ''}
          </h2>
        </div>
        {preview && (
          <span className="etl-results-meta">
            {preview.rows.length} righe di {preview.columns.length} colonne
          </span>
        )}
      </div>
      {stale && (
        <p role="status">
          Anteprima obsoleta: eseguila di nuovo per vedere le modifiche.
        </p>
      )}
      {!preview && <p>Seleziona un nodo sul canvas e premi Anteprima.</p>}
      {!!disconnectedLabels.length && (
        <p>Nodi scollegati: {disconnectedLabels.join(', ')}</p>
      )}
      {preview && (
        <div className="table-scroll">
          <table className="native-table" aria-label="Anteprima ETL">
            <thead>
              <tr>
                {preview.columns.map((column) => (
                  <th key={column.name}>
                    {column.name}
                    <small>{column.type}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row, index) => (
                <tr key={index}>
                  {preview.columns.map((column) => (
                    <td key={column.name}>{String(row[column.name] ?? '—')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {preview.rows.length === 0 && <p>Schema valido, nessuna riga.</p>}
        </div>
      )}
      <details>
        <summary>Cronologia esecuzioni ({runs.length})</summary>
        <ul>
          {runs
            .slice()
            .reverse()
            .map((run) => (
              <li key={run.id}>
                {formatTimestamp(run.createdAt)} · {run.status}
                {run.error && (
                  <p role="alert">{formatEtlError(run.error, nodes)}</p>
                )}
                {run.result && 'id' in run.result && (
                  <a href={`/api/v1/datasets/${run.result.id}/download`}>
                    Scarica {run.result.name}
                  </a>
                )}
              </li>
            ))}
        </ul>
      </details>
    </section>
  );
}
