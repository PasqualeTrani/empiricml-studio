import {
  AnalysisJob,
  EditorConfiguration,
  NativeTable,
} from '../types/empiric';

function FoldTable({ table }: { table: NativeTable }) {
  return (
    <div className="table-scroll">
      <table className="native-table">
        <thead>
          <tr>
            {table.columns.map((c) => (
              <th key={c.name}>{c.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {table.columns.map((c) => (
                <td key={c.name}>{String(row[c.name] ?? '—')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function AnalysisResults({
  job,
  onUse,
}: {
  job: AnalysisJob;
  onUse?: (draft: EditorConfiguration) => void;
}) {
  const result = job.result;
  if (!result) return null;
  return (
    <div>
      {result.retained && <p>Metrica di selezione: {job.metric}</p>}
      {result.retained && (
        <>
          <p>Feature iniziali: {result.initial?.join(', ') || 'Nessuna'}</p>
          <p>Mantenute: {result.retained.join(', ') || 'Nessuna'}</p>
          <p>Eliminate: {result.removed?.join(', ') || 'Nessuna'}</p>
          <p>
            Criterio nativo di eliminazione: importanza media ≤ 0. I valori
            indefiniti sono mostrati come —.
          </p>
          {result.steps?.map((step, index) => (
            <details key={index}>
              <summary>
                Passaggio {index + 1} · eliminate:{' '}
                {step.removed.join(', ') || 'Nessuna'}
              </summary>
              {step.native && <FoldTable table={step.native} />}
            </details>
          ))}
          {onUse && (
            <button
              disabled={!result.retained.length}
              onClick={() => {
                if (result.draft) onUse?.(result.draft);
              }}
            >
              Usa queste feature
            </button>
          )}
          {!result.retained.length && (
            <p>
              Nessuna feature mantenuta: impossibile avviare un modello senza
              input.
            </p>
          )}
        </>
      )}
      {result.metrics && (
        <>
          <p>Dataset di test: {job.testDatasetName}</p>
          <div className="table-scroll">
            <table className="native-table">
              <thead>
                <tr>
                  <th>Metrica</th>
                  <th>Media CV</th>
                  <th>Training del refit</th>
                  <th>Test</th>
                </tr>
              </thead>
              <tbody>
                {result.metrics.map((metric) => (
                  <tr key={metric.name}>
                    <th>{metric.name}</th>
                    <td>{metric.cv ?? '—'}</td>
                    <td>{metric.train ?? '—'}</td>
                    <td>{metric.test ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl>
            <div>
              <dt>Tempo di training (s)</dt>
              <dd>{String(result.native?.duration_train ?? '—')}</dd>
            </div>
            <div>
              <dt>Tempo di inferenza (s)</dt>
              <dd>{String(result.native?.duration_inf ?? '—')}</dd>
            </div>
          </dl>
        </>
      )}
      <details>
        <summary>Configurazione e versioni</summary>
        <pre className="analysis-configuration">
          {JSON.stringify(
            { configuration: job.configuration, versions: job.versions },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  );
}
