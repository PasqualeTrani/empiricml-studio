import { useRef } from 'react';
import { TestTube2 } from 'lucide-react';
import { useModalFocus } from '../hooks/useModalFocus';
import { Experiment, Laboratory } from '../types/empiric';
import { NativeResultsTable } from './NativeResultsTable';
import { statusLabel } from './ExperimentStatus';

export function ModelDetailModal({
  experiment,
  laboratory,
  onClose,
}: {
  experiment: Experiment | null;
  laboratory: Laboratory | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus(!!experiment, onClose, closeRef);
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
            <section className="detail-section">
              <h3>Modelli addestrati</h3>
              <div className="table-scroll">
                <table className="native-table">
                  <thead>
                    <tr>
                      <th>Fold</th>
                      <th>Iterazioni</th>
                      <th>Iterazione migliore</th>
                    </tr>
                  </thead>
                  <tbody>
                    {experiment.result.folds.map((f) => (
                      <tr key={f.fold}>
                        <td>{f.fold}</td>
                        <td>{f.fittedIterations ?? '—'}</td>
                        <td>{f.bestIteration ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <details className="technical-details">
              <summary>Versioni e parametri tecnici</summary>
              <pre>
                {JSON.stringify(
                  { configuration: config, ...experiment.result },
                  null,
                  2,
                )}
              </pre>
            </details>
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
