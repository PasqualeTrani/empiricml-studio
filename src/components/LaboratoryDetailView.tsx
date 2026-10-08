import { useState } from 'react';
import { post } from '../api';
import { Experiment, Laboratory, Project } from '../types/empiric';

interface Props {
  project: Project;
  laboratory: Laboratory;
  onBack: () => void;
  onOpenNewExperiment: () => void;
  onInspectExperiment: (experiment: Experiment) => void;
}
const minimized = new Set(['RMSE', 'MAE', 'Brier Score', 'Log-Loss']);
export function LaboratoryDetailView({
  laboratory,
  onBack,
  onOpenNewExperiment,
  onInspectExperiment,
}: Props) {
  const [metric, setMetric] = useState(laboratory.metrics[0]);
  const [query, setQuery] = useState('');
  const [reference, setReference] = useState('');
  const [candidate, setCandidate] = useState('');
  const [comparison, setComparison] = useState('');
  const [busy, setBusy] = useState(false);
  const list = laboratory.experiments
    .filter((e) => e.name.toLowerCase().includes(query.toLowerCase()))
    .sort(rankByMetric(metric));
  return (
    <section className="workspace-results">
      <button onClick={onBack}>Back to project</button>
      <h1>{laboratory.name}</h1>
      <p>{laboratory.description}</p>
      <p>
        {laboratory.datasetName} · {laboratory.targetVariable} ·{' '}
        {laboratory.problem} · {laboratory.validationMethod} ·{' '}
        {laboratory.cvFolds} folds
      </p>
      <p>
        Immutable protocol. Baselines disabled. Comparison:{' '}
        {laboratory.comparisonDetail}.
      </p>
      <button onClick={onOpenNewExperiment}>New experiment</button>
      <label>
        Leaderboard metric
        <select value={metric} onChange={(e) => setMetric(e.target.value)}>
          {laboratory.metrics.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Filter experiments
        <input
          aria-label="Filter experiments"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {!list.length ? (
        <p>No experiments yet. Create a pipeline to begin.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Experiment</th>
              <th>Status</th>
              <th>{metric}</th>
              <th>Standard deviation</th>
              <th>Training seconds</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td>{e.name}</td>
                <td>{e.status}</td>
                <td>{e.result?.summary[metric]?.mean.toFixed(5) ?? '—'}</td>
                <td>{e.result?.summary[metric]?.std.toFixed(5) ?? '—'}</td>
                <td>
                  {e.result
                    ? (
                        e.result.folds.reduce(
                          (sum, f) => sum + f.trainingSeconds,
                          0,
                        ) / e.result.folds.length
                      ).toFixed(3)
                    : '—'}
                </td>
                <td>
                  <button onClick={() => onInspectExperiment(e)}>
                    Details
                  </button>
                  {e.error && <p role="alert">{e.error}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <fieldset>
        <legend>Compare completed experiments</legend>
        {[
          ['Reference', reference, setReference],
          ['Candidate', candidate, setCandidate],
        ].map(([label, value, setter]) => (
          <label key={String(label)}>
            {String(label)}
            <select
              value={value as string}
              onChange={(e) => (setter as (v: string) => void)(e.target.value)}
            >
              <option value="">Choose experiment</option>
              {laboratory.experiments
                .filter((e) => e.status === 'completed')
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
        ))}
        <button
          disabled={busy || !reference || !candidate || reference === candidate}
          onClick={async () => {
            setBusy(true);
            try {
              setComparison(
                JSON.stringify(
                  await post(`/laboratories/${laboratory.id}/comparisons`, {
                    referenceId: reference,
                    candidateId: candidate,
                  }),
                  null,
                  2,
                ),
              );
            } catch (e) {
              setComparison(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Comparing…' : 'Compare'}
        </button>
        <pre>{comparison}</pre>
      </fieldset>
    </section>
  );
}

function rankByMetric(metric: string) {
  return (a: Experiment, b: Experiment) => {
    const x = a.result?.summary[metric]?.mean;
    const y = b.result?.summary[metric]?.mean;
    if (x === undefined) return 1;
    if (y === undefined) return -1;
    return minimized.has(metric) ? x - y : y - x;
  };
}
