import { FeatureAnalysisDialog } from './FeatureAnalysisDialog';
import { CreateExperimentModal } from './CreateExperimentModal';
import { useEffect, useState } from 'react';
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

interface Props {
  project: Project;
  laboratory: Laboratory;
  onBack: () => void;
  onOpenNewExperiment: () => void;
  onAddExperiment?: () => void | Promise<void>;
  onInspectExperiment: (experiment: Experiment, focus?: AnalysisFocus) => void;
}
export function LaboratoryDetailView({
  project,
  laboratory,
  onBack,
  onOpenNewExperiment,
  onInspectExperiment,
  onAddExperiment,
}: Props) {
  const [analysis, setAnalysis] = useState<{
    experiment: Experiment;
    kind: AnalysisFocus['kind'];
  }>();
  const [query, setQuery] = useState('');
  const [compact, setCompact] = useState(false);
  const [derived, setDerived] = useState<EditorConfiguration>();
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
  useEffect(() => setDerived(undefined), [laboratory.id]);
  const pending = laboratory.experiments.filter(
    (e) => e.status !== 'completed',
  );
  return (
    <>
      {analysis && (
        <FeatureAnalysisDialog
          experiment={analysis.experiment}
          laboratory={laboratory}
          kind={analysis.kind}
          onClose={() => setAnalysis(undefined)}
          onStarted={(focus) => {
            setAnalysis(undefined);
            onInspectExperiment(analysis.experiment, focus);
          }}
        />
      )}
      {derived && (
        <CreateExperimentModal
          laboratory={laboratory}
          initialConfiguration={derived}
          onClose={() => setDerived(undefined)}
          onAddExperiment={onAddExperiment || (() => {})}
        />
      )}
      <div className="space-y-8 pb-16">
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

        <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-2 gap-4 border-b border-[var(--border-subtle)]">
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

          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {selected && (
              <div className="flex flex-col items-start gap-1 min-w-0">
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  onClick={() =>
                    setDerived(
                      copyExperimentConfiguration(selected.configuration),
                    )
                  }
                >
                  Crea da selezionato
                </button>
                <span
                  className="max-w-64 truncate text-xs text-[var(--text-muted)]"
                  title={selected.name}
                >
                  Origine: {selected.name}
                </span>
              </div>
            )}
            <button
              onClick={onOpenNewExperiment}
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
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
            <button
              type="button"
              className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] aria-pressed:bg-[var(--accent-subtle)] aria-pressed:text-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              aria-pressed={compact}
              onClick={() => setCompact(!compact)}
            >
              Vista compatta
            </button>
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
          {selected && (
            <div className="results-toolbar" aria-label="Azioni sulle feature">
              <button
                type="button"
                onClick={() =>
                  setAnalysis({
                    experiment: selected,
                    kind: 'feature-importances',
                  })
                }
              >
                Importanza delle feature
              </button>
              <button
                type="button"
                onClick={() =>
                  setAnalysis({
                    experiment: selected,
                    kind: 'feature-selections',
                  })
                }
              >
                Selezione automatica delle feature
              </button>
            </div>
          )}
          <NativeResultsTable
            table={laboratory.results}
            metrics={laboratory.metrics}
            experiments={laboratory.experiments}
            query={query}
            compact={compact}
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
