import { RefObject, useRef, useState } from 'react';
import { useAnalysisResource } from '../hooks/useAnalysisResource';
import {
  AnalysisFocus,
  Experiment,
  ImportanceJob,
  Laboratory,
} from '../types/empiric';
import { statusLabel } from './ExperimentStatus';
import { FeatureAnalysisDialog } from './FeatureAnalysisDialog';
import { formatTimestamp } from './formatTimestamp';
import { ImportanceResults } from './ImportanceResults';

interface ExperimentFeatureAnalysisProps {
  experiment: Experiment;
  laboratory: Laboratory;
  initialFocus?: AnalysisFocus;
  focusRef?: RefObject<HTMLButtonElement | null>;
}

function useExperimentFeatureAnalysis({
  experiment,
  laboratory,
  initialFocus,
  focusRef,
}: ExperimentFeatureAnalysisProps) {
  const actionRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = () =>
    requestAnimationFrame(() =>
      (actionRef.current || historyRef.current)?.focus(),
    );
  const [showHistory, setShowHistory] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [startedId, setStartedId] = useState(
    initialFocus?.kind === 'feature-importances'
      ? initialFocus.jobId
      : undefined,
  );
  const [chosenId, setChosenId] = useState<string>();
  const history = useAnalysisResource<ImportanceJob[]>(
    `/laboratories/${laboratory.id}/feature-importances?experimentId=${encodeURIComponent(experiment.id)}`,
  );
  const latest = history?.data?.reduce<ImportanceJob | undefined>(
    (last, item) => (!last || item.createdAt > last.createdAt ? item : last),
    undefined,
  );
  // Keep the accepted job authoritative even when history polling lags behind.
  const submitted = useAnalysisResource<ImportanceJob>(
    startedId ? `/jobs/${startedId}` : null,
  );
  const currentId = currentImportanceId(latest, submitted?.data, startedId);
  const latestDetail = useAnalysisResource<ImportanceJob>(
    currentId && currentId !== startedId ? `/jobs/${currentId}` : null,
  );
  const current = currentId === startedId ? submitted : latestDetail;
  const job = current?.data;
  const historical = useAnalysisResource<ImportanceJob>(
    chosenId && chosenId !== currentId ? `/jobs/${chosenId}` : null,
  );
  const displayed = chosenId && chosenId !== currentId ? historical?.data : job;
  const failed = job?.status === 'failed' || job?.status === 'interrupted';
  const empty = history?.data?.length === 0 && !startedId;
  const canStart =
    !!history?.data && !history.error && !current?.error && (empty || failed);
  return {
    experiment,
    laboratory,
    focusRef,
    actionRef,
    historyRef,
    restoreFocus,
    showHistory,
    setShowHistory,
    confirming,
    setConfirming,
    submitting,
    setSubmitting,
    startedId,
    setStartedId,
    chosenId,
    setChosenId,
    history,
    currentId,
    current,
    job,
    historical,
    displayed,
    failed,
    empty,
    canStart,
  };
}

export function ExperimentFeatureAnalysis(
  props: ExperimentFeatureAnalysisProps,
) {
  const state = useExperimentFeatureAnalysis(props);
  const {
    experiment,
    laboratory,
    focusRef,
    actionRef,
    historyRef,
    restoreFocus,
    showHistory,
    setShowHistory,
    confirming,
    setConfirming,
    submitting,
    setSubmitting,
    setStartedId,
    setChosenId,
    canStart,
  } = state;
  return (
    <section className="feature-analysis" aria-label="Analisi delle feature">
      <header className="analysis-heading">
        <h3>Permutation Importance delle Features</h3>
        <div className="results-toolbar">
          {canStart && !submitting && (
            <button
              ref={actionRef}
              type="button"
              onClick={() => setConfirming(true)}
            >
              Importanza Features
            </button>
          )}
          <button
            type="button"
            ref={(node) => {
              historyRef.current = node;
              if (focusRef) focusRef.current = node;
            }}
            aria-expanded={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            Cronologia importanza
          </button>
        </div>
      </header>
      {confirming && (
        <FeatureAnalysisDialog
          experiment={experiment}
          laboratory={laboratory}
          kind="feature-importances"
          onClose={() => {
            setConfirming(false);
            restoreFocus();
          }}
          onSubmittingChange={setSubmitting}
          onStarted={(focus) => {
            setStartedId(focus.jobId);
            setChosenId(undefined);
            setConfirming(false);
            restoreFocus();
          }}
        />
      )}
      <FeatureAnalysisHistory state={state} />
    </section>
  );
}

function FeatureAnalysisHistory({
  state,
}: {
  state: Pick<
    ReturnType<typeof useExperimentFeatureAnalysis>,
    | 'history'
    | 'current'
    | 'historical'
    | 'submitting'
    | 'failed'
    | 'job'
    | 'empty'
    | 'startedId'
    | 'currentId'
    | 'showHistory'
    | 'chosenId'
    | 'setChosenId'
    | 'displayed'
  >;
}) {
  const {
    history,
    current,
    historical,
    submitting,
    failed,
    job,
    empty,
    startedId,
    currentId,
    showHistory,
    chosenId,
    setChosenId,
    displayed,
  } = state;
  return (
    <>
      <section className="detail-section" aria-label="Cronologia importanza">
        {history?.error && <p role="alert">{history.error}</p>}
        {current?.error && <p role="alert">{current.error}</p>}
        {historical?.error && <p role="alert">{historical.error}</p>}
        {submitting ? (
          <p role="status">Invio elaborazione…</p>
        ) : (
          <>
            {failed && job && (
              <p role="alert">
                L’ultima analisi è{' '}
                {job.status === 'failed' ? 'fallita' : 'interrotta'}. Puoi
                riprovare con “Importanza Features”. {job.error}
              </p>
            )}
            {empty && <p>Nessuna elaborazione per questo esperimento.</p>}
            {!history && !startedId && (
              <p role="status">Caricamento cronologia…</p>
            )}
            {currentId && !job && !current?.error && (
              <p role="status">Caricamento elaborazione…</p>
            )}
            {job && (
              <p role="status">
                {job.metric} · {job.nIters ?? '—'} permutazioni ·{' '}
                {statusLabel(job.status)}
              </p>
            )}
          </>
        )}
        <div className="analysis-history-list" hidden={!showHistory}>
          <ul>
            {history?.data?.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === (chosenId || currentId)}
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
        </div>
        {chosenId && chosenId !== currentId && displayed && (
          <p role="status">
            Analisi selezionata: {displayed.metric} ·{' '}
            {statusLabel(displayed.status)}
            {displayed.error && ` · ${displayed.error}`}
          </p>
        )}
        {displayed?.result && (
          <ImportanceResults features={displayed.result.features} />
        )}
      </section>
    </>
  );
}

function currentImportanceId(
  latest: ImportanceJob | undefined,
  submitted: ImportanceJob | undefined,
  startedId: string | undefined,
) {
  const currentId =
    latest && submitted && latest.createdAt > submitted.createdAt
      ? latest.id
      : startedId || latest?.id;
  return currentId;
}
