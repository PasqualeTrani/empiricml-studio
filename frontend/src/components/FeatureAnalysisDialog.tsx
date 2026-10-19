import { useRef, useState } from 'react';
import { api } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import { AnalysisFocus, Experiment, Laboratory } from '../types/empiric';

export function FeatureAnalysisDialog({
  experiment,
  laboratory,
  kind,
  onClose,
  onStarted,
  onSubmittingChange,
}: {
  experiment: Experiment;
  laboratory: Laboratory;
  kind: AnalysisFocus['kind'];
  onClose: () => void;
  onStarted: (focus: AnalysisFocus) => void;
  onSubmittingChange?: (submitting: boolean) => void;
}) {
  const [iterations, setIterations] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useModalFocus(
    true,
    () => {
      if (!submitting.current) onClose();
    },
    input,
  );
  const selection = kind === 'feature-selections';
  const title = selection
    ? 'Selezione automatica delle feature'
    : 'Importanza delle feature';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="editor-overlay"
    >
      <section className="editor-panel">
        <h2>{title}</h2>
        <p>
          Esperimento: <strong>{experiment.name}</strong>
        </p>
        <p>
          Metrica: <strong>{laboratory.metrics[0]}</strong> (prima metrica del
          laboratorio).
        </p>
        <p>
          L’importanza usa i modelli salvati e le partizioni originali dei fold.
        </p>
        {selection && (
          <p>
            Le feature con importanza media ≤ 0 vengono eliminate. Ogni
            riduzione avvia un nuovo esperimento, fino a quando non ci sono
            altre eliminazioni. Il test separato non influenza la selezione.
          </p>
        )}
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              submitting.current ||
              !Number.isInteger(iterations) ||
              iterations < 1 ||
              iterations > 100
            )
              return;
            submitting.current = true;
            setBusy(true);
            onSubmittingChange?.(true);
            setError('');
            try {
              const job = await api<{ id: string }>(
                `/laboratories/${laboratory.id}/${kind}`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    experimentId: experiment.id,
                    nIters: iterations,
                  }),
                },
              );
              onStarted({ kind, jobId: job.id });
            } catch (failure) {
              setError(String(failure));
            } finally {
              submitting.current = false;
              setBusy(false);
              onSubmittingChange?.(false);
            }
          }}
        >
          <label>
            Permutazioni per feature
            <input
              ref={input}
              type="number"
              required
              min={1}
              max={100}
              step={1}
              value={Number.isNaN(iterations) ? '' : iterations}
              disabled={busy}
              onChange={(event) => setIterations(event.target.valueAsNumber)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">Invio elaborazione…</p>}
          <footer className="modal-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              Annulla
            </button>
            <button className="primary-action" disabled={busy}>
              {selection ? 'Avvia selezione' : 'Avvia analisi'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
