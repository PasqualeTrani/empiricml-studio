import { useState } from 'react';
import { ExperimentAnalysisForm } from './ExperimentAnalysisForm';
import { useAnalysisResource } from '../hooks/useAnalysisResource';
import { AnalysisJob, EditorConfiguration, Laboratory } from '../types/empiric';
import { AnalysisResults } from './AnalysisResults';
import { formatTimestamp } from './formatTimestamp';
import { statusLabel } from './ExperimentStatus';

export function ExperimentAnalysisPanel({
  laboratory,
  kind,
  onUse,
}: {
  laboratory: Laboratory;
  kind: 'feature-selections' | 'test-evaluations';
  onUse?: (draft: EditorConfiguration) => void;
}) {
  const selection = kind === 'feature-selections';
  const title = selection
    ? 'Selezione automatica delle feature'
    : 'Valutazione finale sul test set';
  const [jobId, setJobId] = useState('');
  const [refresh, setRefresh] = useState(0);
  const path = `/laboratories/${laboratory.id}/${kind}`;
  const history = useAnalysisResource<AnalysisJob[]>(path, refresh);
  const detail = useAnalysisResource<AnalysisJob>(
    jobId ? `/jobs/${jobId}` : null,
  );
  return (
    <section className="results-panel analysis-panel" aria-label={title}>
      <h2>{title}</h2>
      <p>
        {selection
          ? 'La selezione riaddestra sui fold del laboratorio. Usa un test separato per misurare il risultato su dati non utilizzati dalla selezione. Il risultato apre una bozza da controllare e avviare manualmente.'
          : 'Un nuovo fit usa il training e valuta il test separato. Il test non influenza preprocessing, selezione o early stopping. Ogni avvio conserva una valutazione indipendente.'}
      </p>
      <ExperimentAnalysisForm
        laboratory={laboratory}
        kind={kind}
        onStarted={(job) => {
          setJobId(job.id);
          setRefresh((value) => value + 1);
        }}
      />
      {history?.error && <p role="alert">{history.error}</p>}
      <h3>Cronologia</h3>
      <ul>
        {history?.data?.map((job) => (
          <li key={job.id}>
            <button
              aria-pressed={job.id === jobId}
              onClick={() => setJobId(job.id)}
            >
              {job.name} · {job.testDatasetName} ·{' '}
              {formatTimestamp(job.createdAt)}
            </button>{' '}
            — {statusLabel(job.status)}
            {job.error && <p role="alert">{job.error}</p>}
          </li>
        ))}
      </ul>
      {detail?.error && <p role="alert">{detail.error}</p>}
      {detail?.data && (
        <>
          <p role="status">{statusLabel(detail.data.status)}</p>
          {detail.data.error && <p role="alert">{detail.data.error}</p>}
          <AnalysisResults job={detail.data} onUse={onUse} />
        </>
      )}
    </section>
  );
}
