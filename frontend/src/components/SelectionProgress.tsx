import {
  Experiment,
  Laboratory,
  SelectionProgress as Progress,
} from '../types/empiric';

export function SelectionProgress({
  progress,
  laboratory,
  onInspect,
}: {
  progress: Progress;
  laboratory: Laboratory;
  onInspect?: (experiment: Experiment) => void;
}) {
  function experimentLink(id: string, label?: string) {
    const experiment = laboratory.experiments.find((item) => item.id === id);
    return experiment ? (
      <button type="button" onClick={() => onInspect?.(experiment)}>
        {label || experiment.name}
      </button>
    ) : (
      <span>Esperimento non più disponibile</span>
    );
  }
  return (
    <div>
      <p>
        Fase:{' '}
        {
          {
            importance: 'analisi dei modelli salvati',
            training: 'addestramento del set ridotto',
            completed: 'conclusa',
          }[progress.phase]
        }
      </p>
      <p>Feature mantenute: {progress.retained.join(', ') || 'Nessuna'}</p>
      <p>Feature eliminate: {progress.removed.join(', ') || 'Nessuna'}</p>
      <ol>
        {progress.steps.map((step, index) => (
          <li key={step.importanceId}>
            Passaggio {index + 1}: {experimentLink(step.experimentId)}
            <p>
              Eliminate: {step.removed.join(', ') || 'Nessuna'} · Mantenute:{' '}
              {step.retained.join(', ') || 'Nessuna'}
            </p>
          </li>
        ))}
      </ol>
      {progress.conclusion === 'no-removal' && (
        <p>
          Nessun’altra feature da eliminare. Esperimento finale:{' '}
          {experimentLink(progress.finalExperimentId!)}
        </p>
      )}
      {progress.conclusion === 'all-removed' && (
        <p>
          Tutte le feature sono state eliminate: impossibile addestrare un
          modello senza input.
        </p>
      )}
      {progress.phase !== 'completed' && (
        <p>
          Esperimento corrente: {experimentLink(progress.currentExperimentId)}
        </p>
      )}
    </div>
  );
}
