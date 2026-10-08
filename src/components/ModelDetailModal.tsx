import { Experiment, Laboratory } from '../types/empiric';
export function ModelDetailModal({
  experiment,
  onClose,
}: {
  experiment: Experiment | null;
  laboratory: Laboratory | null;
  onClose: () => void;
}) {
  if (!experiment) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Experiment details"
      className="editor-overlay"
    >
      <section className="editor-panel">
        <h2>{experiment.name}</h2>
        <p>{experiment.status}</p>
        {experiment.error && <p role="alert">{experiment.error}</p>}
        <h3>Requested configuration</h3>
        <pre>{JSON.stringify(experiment.configuration, null, 2)}</pre>
        <h3>Fold metrics, timings, effective parameters and versions</h3>
        <pre>{JSON.stringify(experiment.result, null, 2)}</pre>
        <button onClick={onClose}>Close</button>
      </section>
    </div>
  );
}
