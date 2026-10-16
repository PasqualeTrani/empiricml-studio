import { RefObject, useState } from 'react';
import { useAnalysisResource } from '../hooks/useAnalysisResource';
import {
  AnalysisFocus,
  AnalysisJob,
  Experiment,
  ImportanceJob,
  Laboratory,
} from '../types/empiric';
import { ImportanceResults } from './ImportanceResults';
import { AnalysisResults } from './AnalysisResults';
import { SelectionProgress } from './SelectionProgress';
import { statusLabel } from './ExperimentStatus';
import { formatTimestamp } from './formatTimestamp';

function AnalysisHistory({
  experiment,
  laboratory,
  kind,
  initialJobId,
  onInspect,
}: {
  experiment: Experiment;
  laboratory: Laboratory;
  kind: AnalysisFocus['kind'];
  initialJobId?: string;
  onInspect?: (experiment: Experiment) => void;
}) {
  const [chosenId, setChosenId] = useState(initialJobId);
  const history = useAnalysisResource<(ImportanceJob | AnalysisJob)[]>(
    `/laboratories/${laboratory.id}/${kind}?experimentId=${encodeURIComponent(experiment.id)}`,
  );
  const latest = history?.data?.reduce<ImportanceJob | AnalysisJob | undefined>(
    (last, item) => (!last || item.createdAt > last.createdAt ? item : last),
    undefined,
  );
  const jobId = chosenId || latest?.id;
  const detail = useAnalysisResource<ImportanceJob | AnalysisJob>(
    jobId ? `/jobs/${jobId}` : null,
  );
  const job = detail?.data;
  const selection = kind === 'feature-selections';
  const selectionJob = job as AnalysisJob | undefined;
  const importanceJob = job as ImportanceJob | undefined;
  return (
    <section
      className="detail-section"
      aria-label={selection ? 'Cronologia selezioni' : 'Cronologia importanza'}
    >
      <h3>{selection ? 'Cronologia selezioni' : 'Cronologia importanza'}</h3>
      <p>
        {selection
          ? 'Ogni riduzione crea un esperimento autonomo. La chiusura della vista lascia proseguire il lavoro.'
          : 'Permutazione indipendente di ogni feature finale dopo il preprocessing. La media usa solo valori finiti; i valori negativi e indefiniti sono conservati.'}
      </p>
      {history?.error && <p role="alert">{history.error}</p>}
      {history?.data?.length === 0 && (
        <p>Nessuna elaborazione per questo esperimento.</p>
      )}
      <ul>
        {history?.data?.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-pressed={item.id === jobId}
              onClick={() => setChosenId(item.id)}
            >
              {formatTimestamp(item.createdAt)} · {item.nIters ?? '—'}{' '}
              permutazioni · {statusLabel(item.status)}
            </button>
            {' · '}
            {item.analysisMode === 'saved-folds'
              ? 'Modelli salvati'
              : 'Storica con riaddestramento'}
          </li>
        ))}
      </ul>
      {detail?.error && <p role="alert">{detail.error}</p>}
      {job && (
        <>
          <p role="status">
            {job.metric} · {job.nIters ?? '—'} permutazioni ·{' '}
            {statusLabel(job.status)}
          </p>
          {job.error && <p role="alert">{job.error}</p>}
          {!selection && importanceJob?.result && (
            <ImportanceResults features={importanceJob.result.features} />
          )}
          {selection && selectionJob?.progress && (
            <SelectionProgress
              progress={selectionJob.progress}
              laboratory={laboratory}
              onInspect={onInspect}
            />
          )}
          {selection && selectionJob && !selectionJob.analysisMode && (
            <AnalysisResults job={selectionJob} />
          )}
        </>
      )}
    </section>
  );
}

export function ExperimentFeatureAnalysis({
  experiment,
  laboratory,
  initialFocus,
  focusRef,
  onInspect,
}: {
  experiment: Experiment;
  laboratory: Laboratory;
  initialFocus?: AnalysisFocus;
  focusRef?: RefObject<HTMLButtonElement | null>;
  onInspect?: (experiment: Experiment) => void;
}) {
  const [kind, setKind] = useState<AnalysisFocus['kind']>(
    initialFocus?.kind || 'feature-importances',
  );
  return (
    <section aria-label="Analisi delle feature">
      <div className="results-toolbar">
        <button
          type="button"
          ref={kind === 'feature-importances' ? focusRef : undefined}
          aria-pressed={kind === 'feature-importances'}
          onClick={() => setKind('feature-importances')}
        >
          Importanza delle feature
        </button>
        <button
          type="button"
          ref={kind === 'feature-selections' ? focusRef : undefined}
          aria-pressed={kind === 'feature-selections'}
          onClick={() => setKind('feature-selections')}
        >
          Selezione automatica delle feature
        </button>
      </div>
      <AnalysisHistory
        key={kind}
        experiment={experiment}
        laboratory={laboratory}
        kind={kind}
        initialJobId={
          kind === initialFocus?.kind ? initialFocus.jobId : undefined
        }
        onInspect={onInspect}
      />
    </section>
  );
}
