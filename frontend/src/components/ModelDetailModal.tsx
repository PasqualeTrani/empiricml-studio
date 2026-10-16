import { useRef } from 'react';
import { TestTube2 } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';
import { AnalysisFocus, Experiment, Laboratory } from '../types/empiric';
import { ExperimentFeatureAnalysis } from './ExperimentFeatureAnalysis';
import { NativeResultsTable } from './NativeResultsTable';
import { statusLabel } from './ExperimentStatus';

export function ModelDetailModal({
  experiment,
  laboratory,
  onClose,
  initialAnalysis,
  onInspect,
}: {
  experiment: Experiment | null;
  laboratory: Laboratory | null;
  onClose: () => void;
  initialAnalysis?: AnalysisFocus;
  onInspect?: (experiment: Experiment) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const analysisRef = useRef<HTMLButtonElement>(null);
  useModalFocus(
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
      role="dialog"
      aria-modal="true"
      aria-label="Dettagli esperimento"
      className="editor-overlay"
    >
      <section className="editor-panel">
        <header className="modal-heading">
          <span className="modal-icon">
            <TestTube2 aria-hidden="true" />
          </span>
          <div>
            <h2>{experiment.name}</h2>
            <p>
              {statusLabel(experiment.status)} · {experiment.modelAlgorithm}
              {experiment.nativeExperimentId != null &&
                ` · ID ${experiment.nativeExperimentId}`}
            </p>
          </div>
        </header>
        {experiment.description && <p>{experiment.description}</p>}
        {experiment.launch && (
          <section className="detail-section">
            <h3>
              Lancio{' '}
              {
                {
                  baseline: 'Baseline',
                  'multi-run': 'Multi-run',
                  hpo: 'HPO',
                  batch: 'Batch',
                }[experiment.launch.type]
              }
            </h3>
            <p>
              {experiment.launch.name} · {experiment.launch.position} di{' '}
              {experiment.launch.total}
            </p>
            <p>ID lancio: {experiment.launch.id}</p>
            {experiment.batch && (
              <p>
                Batch · {experiment.batch.position} di {experiment.batch.total}{' '}
                esperimenti · Target:{' '}
                {experiment.batch.targetTransform || 'Originale'}
              </p>
            )}
            {experiment.launch.type === 'hpo' && (
              <p>
                {experiment.launch.primaryMetric && (
                  <>Metrica: {experiment.launch.primaryMetric} · </>
                )}
                {JSON.stringify(experiment.launch.combination)}
              </p>
            )}
            {experiment.launch.parameter && (
              <p>
                {experiment.launch.parameter}=
                {JSON.stringify(experiment.launch.value)}
              </p>
            )}
          </section>
        )}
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
            onInspect={onInspect}
          />
        )}
        {config.baselinePreset && (
          <section className="detail-section">
            <h3>Preset baseline</h3>
            <p>
              {config.baselinePreset.id} · EmpiricML{' '}
              {config.baselinePreset.version}
            </p>
            <p>
              {config.baselinePreset.preprocessing
                .map((step) => step.name)
                .join(' → ') || 'Nessun preprocessing'}
            </p>
            <p>
              CPU e thread limitati, probabilità SVC abilitate, early stopping
              disattivato.
            </p>
          </section>
        )}
        {experiment.error && <p role="alert">{experiment.error}</p>}
        <section className="detail-section">
          <h3>Configurazione dell’esperimento</h3>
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
        <footer className="modal-actions">
          <button ref={closeRef} className="primary-action" onClick={onClose}>
            Chiudi
          </button>
        </footer>
      </section>
    </div>
  );
}
