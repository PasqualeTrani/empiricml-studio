import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAnalysisResource } from '../hooks/useAnalysisResource';
import { Experiment, ImportanceJob, Laboratory } from '../types/empiric';
import { statusLabel } from './ExperimentStatus';
import { formatTimestamp } from './formatTimestamp';
import { ImportanceResults } from './ImportanceResults';

function ImportanceForm({
  experiment,
  laboratory,
  onStarted,
}: {
  experiment: Experiment;
  laboratory: Laboratory;
  onStarted: (job: ImportanceJob) => void;
}) {
  const [iterations, setIterations] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const request = new AbortController();
        controller.current = request;
        setBusy(true);
        setError('');
        try {
          const job = await api<ImportanceJob>(
            `/laboratories/${laboratory.id}/feature-importances`,
            {
              method: 'POST',
              signal: request.signal,
              body: JSON.stringify({
                experimentId: experiment.id,
                nIters: iterations,
              }),
            },
          );
          if (!request.signal.aborted) onStarted(job);
        } catch (failure) {
          if (!request.signal.aborted) setError(String(failure));
        } finally {
          if (!request.signal.aborted) setBusy(false);
        }
      }}
    >
      <p>
        Tutte le {experiment.configuration.features.length} feature finali del
        modello: {experiment.configuration.features.join(', ')}.
      </p>
      <p>
        L’analisi riaddestra la pipeline sui fold del laboratorio con la
        configurazione registrata dell’esperimento. Metrica:{' '}
        <strong>{laboratory.metrics[0]}</strong> (prima metrica del
        laboratorio).
      </p>
      <label>
        Permutazioni per feature
        <input
          type="number"
          required
          min={1}
          max={100}
          step={1}
          value={Number.isNaN(iterations) ? '' : iterations}
          onChange={(event) => setIterations(event.target.valueAsNumber)}
        />
      </label>
      <button className="primary-action" disabled={busy}>
        Avvia analisi
      </button>
      {busy && <p role="status">Invio analisi…</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function FeatureImportancePanel({
  laboratory,
}: {
  laboratory: Laboratory;
}) {
  const completed = laboratory.experiments.filter(
    (experiment) => experiment.status === 'completed',
  );
  const [experimentId, setExperimentId] = useState('');
  const [jobId, setJobId] = useState('');
  const [refresh, setRefresh] = useState(0);
  const history = useAnalysisResource<ImportanceJob[]>(
    `/laboratories/${laboratory.id}/feature-importances`,
    refresh,
  );
  const selected =
    completed.find((experiment) => experiment.id === experimentId) ??
    completed[0];
  const detail = useAnalysisResource<ImportanceJob>(
    jobId ? `/jobs/${jobId}` : null,
  );
  return (
    <section
      className="results-panel analysis-panel"
      aria-label="Importanza delle feature"
    >
      <h2>Importanza delle feature</h2>
      <p>
        Peggioramento percentuale relativo della metrica dopo la permutazione
        indipendente di ogni feature finale. I valori possono essere negativi e
        non sono normalizzati per sommare a 100. La media usa solo i fold con
        valore finito.
      </p>
      {completed.length ? (
        <>
          <label>
            Esperimento da analizzare
            <select
              value={selected?.id || ''}
              onChange={(event) => setExperimentId(event.target.value)}
            >
              {completed.map((experiment) => (
                <option key={experiment.id} value={experiment.id}>
                  {experiment.name}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <ImportanceForm
              key={selected.id}
              experiment={selected}
              laboratory={laboratory}
              onStarted={(job) => {
                setJobId(job.id);
                setRefresh((value) => value + 1);
              }}
            />
          )}
        </>
      ) : (
        <p>Completa un esperimento per analizzarne le feature.</p>
      )}
      <h3>Cronologia analisi</h3>
      {history?.error && <p role="alert">{history.error}</p>}
      <ul>
        {history?.data?.map((job) => (
          <li key={job.id}>
            <button
              aria-pressed={job.id === jobId}
              onClick={() => setJobId(job.id)}
            >
              {job.name} · {formatTimestamp(job.createdAt)} · {job.nIters}{' '}
              permutazioni
            </button>{' '}
            — {statusLabel(job.status)}
          </li>
        ))}
      </ul>
      {detail?.error && <p role="alert">{detail.error}</p>}
      {detail?.data && (
        <div>
          <p role="status">
            {detail.data.name} · {detail.data.metric} · {detail.data.nIters}{' '}
            permutazioni · {statusLabel(detail.data.status)}
          </p>
          {detail.data.error && <p role="alert">{detail.data.error}</p>}
          {detail.data.result && (
            <ImportanceResults features={detail.data.result.features} />
          )}
        </div>
      )}
    </section>
  );
}
