import { useState } from 'react';
import { useAnalysisSubmission } from '../hooks/useAnalysisSubmission';
import { AnalysisJob, Laboratory } from '../types/empiric';

export function ExperimentAnalysisForm({
  laboratory,
  kind,
  onStarted,
}: {
  laboratory: Laboratory;
  kind: 'feature-selections' | 'test-evaluations';
  onStarted: (job: AnalysisJob) => void;
}) {
  const selection = kind === 'feature-selections';
  const path = `/laboratories/${laboratory.id}/${kind}`;
  const completed = laboratory.experiments.filter(
    (e) => e.status === 'completed',
  );
  const [experimentId, setExperimentId] = useState('');
  const [iterations, setIterations] = useState(5);
  const { submit, busy, error } = useAnalysisSubmission(path, onStarted);
  const selectedId =
    completed.find((e) => e.id === experimentId)?.id || completed[0]?.id || '';
  return (
    <>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          await submit({
            experimentId: selectedId,
            ...(selection ? { nIters: iterations } : {}),
          });
        }}
      >
        <label>
          Esperimento completato
          <select
            required
            value={selectedId}
            onChange={(event) => setExperimentId(event.target.value)}
          >
            {!completed.length && (
              <option value="">Completa un esperimento</option>
            )}
            {completed.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        {selection && (
          <label>
            Permutazioni per feature
            <input
              required
              type="number"
              min={1}
              max={100}
              step={1}
              value={Number.isNaN(iterations) ? '' : iterations}
              onChange={(event) => setIterations(event.target.valueAsNumber)}
            />
          </label>
        )}
        <button
          className="primary-action"
          disabled={
            busy || !selectedId || (!selection && !laboratory.testDatasetId)
          }
        >
          {selection ? 'Avvia selezione' : 'Valuta sul test set'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
