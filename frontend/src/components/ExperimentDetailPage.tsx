import { useRef } from 'react';
import { TestTube2, ArrowLeft } from 'lucide-react';
import { usePageFocus } from '../hooks/usePageFocus';
import { AnalysisFocus, Experiment, Laboratory } from '../types/empiric';
import { ExperimentFeatureAnalysis } from './ExperimentFeatureAnalysis';
import { NativeResultsTable } from './NativeResultsTable';
import { statusLabel } from './ExperimentStatus';

export function ExperimentDetailPage({
  experiment,
  laboratory,
  onClose,
  initialAnalysis,
}: {
  experiment: Experiment | null;
  laboratory: Laboratory | null;
  onClose: () => void;
  initialAnalysis?: AnalysisFocus;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const analysisRef = useRef<HTMLButtonElement>(null);
  usePageFocus(
    !!experiment,
    onClose,
    initialAnalysis && laboratory && experiment?.status === 'completed'
      ? analysisRef
      : closeRef,
  );

  if (!experiment) return null;
  const config = experiment.configuration;
  return (
    <div
      role="region"
      aria-label="Dettagli esperimento"
      className="experiment-detail-page"
    >
      <section className="editor-panel experiment-detail">
        <button ref={closeRef} className="detail-back" onClick={onClose}>
          <ArrowLeft size={22} aria-hidden="true" /> Torna al laboratorio
        </button>
        <header className="modal-heading">
          <span className="modal-icon">
            <TestTube2 aria-hidden="true" />
          </span>
          <div>
            <h1>{experiment.name}</h1>
            <p>
              {statusLabel(experiment.status)} · {experiment.modelAlgorithm}
              {experiment.nativeExperimentId != null &&
                ` · ID ${experiment.nativeExperimentId}`}
            </p>
          </div>
        </header>
        <div className="experiment-configuration">
          {experiment.error && <p role="alert">{experiment.error}</p>}
          <section className="detail-section">
            <h3>Elementi dell’esperimento</h3>
            <p>
              Trasformazione del target: {config.targetTransform || 'Nessuna'}
            </p>
            <dl className="detail-grid">
              <div>
                <dt>Modello</dt>
                <dd>{config.modelAlgorithm}</dd>
              </div>
              <div>
                <dt>Feature selezionate</dt>
                <dd>{config.features.join(', ')}</dd>
              </div>
              <div>
                <dt>Early stopping</dt>
                <dd>
                  {config.earlyStopping
                    ? `${config.earlyStoppingRounds} iterazioni di pazienza`
                    : 'Disattivato'}
                </dd>
              </div>
              <div>
                <dt>Trasformazioni</dt>
                <dd>
                  {config.steps.map((s) => s.transformer).join(' → ') ||
                    'Nessuna'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        {experiment.description && <p>{experiment.description}</p>}
        {experiment.selection && (
          <p>
            Origine: {experiment.selection.sourceName} · Passaggio{' '}
            {experiment.selection.step}
          </p>
        )}
        {laboratory && experiment.status === 'completed' && (
          <ExperimentFeatureAnalysis
            key={experiment.id}
            experiment={experiment}
            laboratory={laboratory}
            initialFocus={initialAnalysis}
            focusRef={analysisRef}
          />
        )}
        {experiment.result?.execution && (
          <p>
            Riferimento Best: ID{' '}
            {experiment.result.execution.nativeExperimentId} · Fold eseguiti:{' '}
            {experiment.result.execution.evaluatedFolds}/
            {experiment.result.execution.totalFolds}
            {experiment.result.execution.stopped &&
              ' · Troppi fold peggiori del Best di riferimento.'}
          </p>
        )}
        {experiment.result && (
          <>
            <section className="detail-section">
              <h3>Risultati per fold</h3>
              <NativeResultsTable
                table={experiment.result.details}
                metrics={laboratory?.metrics || []}
              />
            </section>
          </>
        )}
      </section>
    </div>
  );
}
