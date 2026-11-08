import { useState } from 'react';
import { DeployDialog } from '../deployments/DeployDialog';
import deployIcon from '../assets/deploy.svg';
import bestIcon from '../assets/best-experiment.svg';
import deleteIcon from '../assets/delete-experiment.svg';
import importanceIcon from '../assets/feature-importance.svg';
import selectionIcon from '../assets/feature-selection.svg';
import draftIcon from '../assets/use-as-draft.svg';
import { copyExperimentConfiguration } from '../hooks/experimentComposition';
import type { useLaboratoryActions } from '../hooks/useLaboratoryActions';
import type {
  AnalysisFocus,
  EditorConfiguration,
  Experiment,
  Laboratory,
} from '../types/empiric';

export function LaboratoryExperimentActions({
  selected,
  laboratory,
  actions,
  compact,
  setCompact,
  onOpenNewExperiment,
  setAnalysis,
}: {
  selected?: Experiment;
  laboratory: Laboratory;
  actions: ReturnType<typeof useLaboratoryActions>;
  compact: boolean;
  setCompact: (value: boolean) => void;
  onOpenNewExperiment: (configuration?: EditorConfiguration) => void;
  setAnalysis: (value: {
    experiment: Experiment;
    kind: AnalysisFocus['kind'];
  }) => void;
}) {
  const [deploying, setDeploying] = useState(false);
  const complete = selected?.status === 'completed';
  const copyable = complete || selected?.status === 'stopped';
  return (
    <div
      className="results-toolbar experiment-actions"
      aria-label="Azioni sugli esperimenti"
    >
      <button
        type="button"
        disabled={!copyable}
        onClick={() => {
          if (selected)
            onOpenNewExperiment(
              copyExperimentConfiguration(selected.configuration),
            );
        }}
      >
        <img src={draftIcon} alt="" /> Usa come Bozza
      </button>
      <button
        type="button"
        disabled={!complete}
        onClick={() => {
          if (selected)
            setAnalysis({
              experiment: selected,
              kind: 'feature-importances',
            });
        }}
      >
        <img src={importanceIcon} alt="" /> Importanza Features
      </button>
      <button
        type="button"
        disabled={!complete}
        onClick={() => {
          if (selected)
            setAnalysis({
              experiment: selected,
              kind: 'feature-selections',
            });
        }}
      >
        <img src={selectionIcon} alt="" /> Selezione Automatica Features
      </button>
      <button
        type="button"
        disabled={
          !selected ||
          laboratory.experiments.some((item) =>
            ['queued', 'running'].includes(item.status),
          )
        }
        onClick={() => actions.setDeleting(selected)}
      >
        <img src={deleteIcon} alt="" /> Elimina
      </button>
      <button
        type="button"
        disabled={!complete || actions.busy}
        onClick={() => selected && void actions.designate(selected)}
      >
        <img src={bestIcon} alt="" /> Best
      </button>
      <button
        type="button"
        disabled={!complete}
        onClick={() => setDeploying(true)}
      >
        <img src={deployIcon} alt="" /> Deploy
      </button>
      {deploying && selected && (
        <DeployDialog
          projectId={laboratory.projectId}
          experimentId={selected.id}
          onClose={() => setDeploying(false)}
        />
      )}
      <label className="compact-control">
        <span>Vista Compatta</span>
        <button
          type="button"
          role="switch"
          aria-label="Vista Compatta"
          aria-checked={compact}
          onClick={() => setCompact(!compact)}
        >
          <span />
        </button>
      </label>
    </div>
  );
}
