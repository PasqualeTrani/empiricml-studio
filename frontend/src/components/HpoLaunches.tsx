import { useAnalysisResource } from '../hooks/useAnalysisResource';
import { Experiment, HpoSummary, Laboratory } from '../types/empiric';

export function HpoLaunches({
  laboratory,
  onInspect,
}: {
  laboratory: Laboratory;
  onInspect: (experiment: Experiment) => void;
}) {
  const resource = useAnalysisResource<HpoSummary[]>(
    `/laboratories/${laboratory.id}/hpo-launches`,
  );
  return (
    <section className="results-panel analysis-panel" aria-label="Ricerche HPO">
      <h2>Ricerche HPO</h2>
      {resource?.error && <p role="alert">{resource.error}</p>}
      {!resource?.data?.length && <p>Nessuna ricerca HPO.</p>}
      {resource?.data?.map((summary) => (
        <article key={summary.launch.id}>
          <h3>
            {summary.launch.name} · {summary.launch.primaryMetric}
          </h3>
          <p>
            {summary.counts.completed +
              summary.counts.failed +
              summary.counts.interrupted}{' '}
            / {summary.total} prove terminate: {summary.counts.completed}{' '}
            completate, {summary.counts.failed} fallite,{' '}
            {summary.counts.interrupted} interrotte; {summary.counts.running} in
            esecuzione e {summary.counts.queued} in coda.
          </p>
          {summary.best ? (
            <p>
              Migliore {summary.provisional ? 'provvisorio' : 'disponibile'}:{' '}
              <button
                onClick={() => {
                  const experiment = laboratory.experiments.find(
                    (e) => e.id === summary.best?.experimentId,
                  );
                  if (experiment) onInspect(experiment);
                }}
              >
                {summary.best.name}
              </button>{' '}
              · {summary.best.score.toPrecision(6)}
            </p>
          ) : (
            <p>Nessun risultato valutabile.</p>
          )}
        </article>
      ))}
      <p>
        Il migliore è selezionato sulla metrica scelta e non indica il
        superamento del confronto statistico.
      </p>
    </section>
  );
}
