import { FeatureAnalysisDialog } from './FeatureAnalysisDialog';
import { useEffect, useRef, useState } from 'react';
import { copyExperimentConfiguration } from '../hooks/experimentComposition';
import { ChevronLeft, Plus, TestTube as TestTube2 } from 'lucide-react';
import {
  AnalysisFocus,
  EditorConfiguration,
  Experiment,
  Laboratory,
  Project,
} from '../types/empiric';
import { LaboratoryPillars, overviewPillars } from './LaboratoryPillars';
import { NativeResultsTable } from './NativeResultsTable';
import { ComparisonPanel } from './ComparisonPanel';
import { statusLabel } from './ExperimentStatus';
import { TestDatasetModal } from './TestDatasetModal';

interface Props {
  project: Project;
  laboratory: Laboratory;
  onBack: () => void;
  onRefresh?: () => void | Promise<void>;
  onOpenNewExperiment: (configuration?: EditorConfiguration) => void;
  onInspectExperiment: (experiment: Experiment, focus?: AnalysisFocus) => void;
}
export function LaboratoryDetailView({
  project,
  laboratory: initialLaboratory,
  onBack,
  onRefresh,
  onOpenNewExperiment,
  onInspectExperiment,
}: Props) {
  const [attachedLab, setAttachedLab] = useState<Laboratory | null>(null);
  const [attaching, setAttaching] = useState(false);
  const newExpButton = useRef<HTMLButtonElement | null>(null);
  const laboratory =
    attachedLab && attachedLab.id === initialLaboratory.id
      ? {
          ...initialLaboratory,
          testDatasetId: attachedLab.testDatasetId,
          testDatasetName: attachedLab.testDatasetName,
        }
      : initialLaboratory;

  const [analysis, setAnalysis] = useState<{
    experiment: Experiment;
    kind: AnalysisFocus['kind'];
  }>();
  const [query, setQuery] = useState('');
  const [compact, setCompact] = useState(false);
  const [selection, setSelection] = useState<{ labId: string; id: string }>();
  const selected = laboratory.experiments.find(
    (experiment) =>
      selection?.labId === laboratory.id &&
      experiment.id === selection.id &&
      experiment.status === 'completed',
  );
  useEffect(() => {
    if (!selected) setSelection(undefined);
  }, [selected]);
  const pending = laboratory.experiments.filter(
    (e) => e.status !== 'completed',
  );
  return (
    <>
      {attaching && (
        <TestDatasetModal
          laboratory={laboratory}
          onClose={() => setAttaching(false)}
          onAttached={(saved) => {
            setAttachedLab(saved);
            setAttaching(false);
            requestAnimationFrame(() => newExpButton.current?.focus());
            void onRefresh?.();
          }}
        />
      )}
      {analysis && (
        <FeatureAnalysisDialog
          experiment={analysis.experiment}
          laboratory={laboratory}
          kind={analysis.kind}
          onClose={() => setAnalysis(undefined)}
          onStarted={(focus) => {
            setAnalysis(undefined);
            if (focus.kind === 'feature-importances')
              onInspectExperiment(analysis.experiment, focus);
          }}
        />
      )}
      <div className="laboratory-view max-w-7xl mx-auto px-5 lg:px-8 py-6 space-y-6 pb-16">
        <nav
          aria-label="Percorso di navigazione"
          className="flex items-center gap-2 text-xs text-[var(--text-muted)]"
        >
          <button
            onClick={onBack}
            className="min-h-[36px] px-2 py-1.5 -ml-2 rounded-md hover:text-[var(--accent-primary)] flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>{project.name}</span>
          </button>
          <span className="text-[var(--border-strong)]" aria-hidden="true">
            /
          </span>
          <span
            className="text-[var(--text-secondary)] font-medium truncate max-w-sm"
            aria-current="page"
          >
            {laboratory.name}
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 gap-4 border-b border-[var(--border-subtle)]">
          <div className="space-y-1.5 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              {laboratory.name}
            </h1>
            {laboratory.description && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {laboratory.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
            {laboratory.testDatasetId ? (
              <span
                className="text-xs text-slate-300 px-3 py-2 rounded-lg bg-ink-800 border border-ink-700 font-mono"
                title="Associazione immutabile"
              >
                Test set: {laboratory.testDatasetName}
              </span>
            ) : (
              <button
                type="button"
                className="btn-secondary test-set-action"
                aria-label="Aggiungi test set"
                onClick={() => setAttaching(true)}
              >
                <Plus size={16} aria-hidden="true" /> Test set
              </button>
            )}
            <button
              ref={newExpButton}
              onClick={() => onOpenNewExperiment()}
              className="btn-primary min-h-[40px]"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              <span>Nuovo Esperimento</span>
            </button>
          </div>
        </div>

        <LaboratoryPillars
          laboratory={laboratory}
          presentation={overviewPillars}
        />

        <section className="results-panel" aria-label="Esiti degli esperimenti">
          <div className="results-toolbar">
            <h2>
              <TestTube2 size={18} aria-hidden="true" /> Esiti degli Esperimenti
              ({laboratory.results.rows.length})
            </h2>
            <label className="result-search">
              <span className="sr-only">Cerca esperimenti</span>
              <input
                type="search"
                placeholder="Cerca esperimenti…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <div
            className="results-toolbar experiment-actions"
            aria-label="Azioni sugli esperimenti"
          >
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (selected)
                  onOpenNewExperiment(
                    copyExperimentConfiguration(selected.configuration),
                  );
              }}
            >
              Crea da selezionato
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (selected)
                  setAnalysis({
                    experiment: selected,
                    kind: 'feature-importances',
                  });
              }}
            >
              Importanza delle feature
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (selected)
                  setAnalysis({
                    experiment: selected,
                    kind: 'feature-selections',
                  });
              }}
            >
              Selezione automatica delle feature
            </button>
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
          {selected && (
            <p className="selected-experiment" title={selected.name}>
              Origine: {selected.name}
            </p>
          )}
          <NativeResultsTable
            table={laboratory.results}
            metrics={laboratory.metrics}
            experiments={laboratory.experiments}
            query={query}
            compact={compact}
            defaultSort={{ field: 'experiment_id', ascending: false }}
            onInspect={onInspectExperiment}
            selectedExperimentId={selected?.id}
            onSelect={(experiment) =>
              setSelection(
                selected?.id === experiment.id
                  ? undefined
                  : { labId: laboratory.id, id: experiment.id },
              )
            }
          />
        </section>
        {!!pending.length && (
          <section
            className="results-panel queue-panel"
            aria-label="Coda delle esecuzioni"
          >
            <h2>Coda delle esecuzioni</h2>
            {pending.map((experiment) => (
              <div className="queue-item" key={experiment.id}>
                <button onClick={() => onInspectExperiment(experiment)}>
                  {experiment.name}
                </button>
                <span className={`status-badge status-${experiment.status}`}>
                  {statusLabel(experiment.status)}
                </span>
                {experiment.error && <p role="alert">{experiment.error}</p>}
              </div>
            ))}
          </section>
        )}
        <ComparisonPanel laboratory={laboratory} />
      </div>
    </>
  );
}
