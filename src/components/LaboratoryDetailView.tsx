import { SearchField, experimentSearch } from './SearchField';
import { ExperimentStatus } from './ExperimentStatus';
import { LaboratoryPillars, overviewPillars } from './LaboratoryPillars';
import { useState, useMemo } from 'react';
import { Project, Laboratory, Experiment } from '../types/empiric';
import {
  ChevronLeft,
  Plus,
  TestTube2,
  AlertTriangle,
  ArrowUpDown,
  ExternalLink,
} from 'lucide-react';

interface Props {
  project: Project;
  laboratory: Laboratory;
  onBack: () => void;
  onOpenNewExperiment: () => void;
  onInspectExperiment: (exp: Experiment) => void;
}

type SortField =
  | 'score'
  | 'stdScore'
  | 'overfittingPercent'
  | 'timestamp'
  | 'name';

export function LaboratoryDetailView({
  project,
  laboratory,
  onBack,
  onOpenNewExperiment,
  onInspectExperiment,
}: Props) {
  const [filterQuery, setFilterQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('score');
  const [sortAsc, setSortAsc] = useState(false);

  const filteredExperiments = useMemo(() => {
    return filterExperiments(
      laboratory.experiments,
      filterQuery,
      sortField,
      sortAsc,
    );
  }, [laboratory.experiments, filterQuery, sortField, sortAsc]);

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false); // default highest score / newest first
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Breadcrumb Navigation */}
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

      {/* Main Header with Level 1 Typography & One Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-2 gap-4 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5 max-w-3xl">
          <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            {laboratory.name}
          </h1>
          {laboratory.description && (
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {laboratory.description}
            </p>
          )}
        </div>

        {/* The One Primary CTA */}
        <button
          onClick={onOpenNewExperiment}
          className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Nuovo Esperimento</span>
        </button>
      </div>

      {/* Overview of the four laboratory characteristics */}
      <LaboratoryPillars
        laboratory={laboratory}
        presentation={overviewPillars}
      />

      {/* Results of all experiments */}
      <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] overflow-hidden shadow-sm">
        {/* Table Toolbar with Search & Count */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TestTube2
              className="w-4 h-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Esiti degli Esperimenti ({laboratory.experiments.length})
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <SearchField
              presentation={experimentSearch}
              value={filterQuery}
              onChange={setFilterQuery}
            />

            <span className="text-[11px] font-mono text-[var(--text-muted)] hidden md:inline">
              Clicca per iperparametri
            </span>
          </div>
        </div>

        {/* Table content */}
        {filteredExperiments.length === 0 ? (
          <div role="status" className="p-10 text-center space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              {filterQuery
                ? `Nessun esperimento corrisponde al filtro "${filterQuery}".`
                : 'Nessun esperimento è stato ancora lanciato in questo laboratorio.'}
            </p>
            {filterQuery ? (
              <button
                onClick={() => setFilterQuery('')}
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer"
              >
                Azzera filtro
              </button>
            ) : (
              <button
                onClick={onOpenNewExperiment}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                + Lancia Primo Esperimento
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="w-full text-left text-xs"
              aria-label="Tabella esiti esperimenti di benchmark"
            >
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] font-mono text-[11px] border-b border-[var(--border-subtle)]">
                <tr>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-[var(--text-secondary)]"
                  >
                    <button
                      onClick={() => handleToggleSort('name')}
                      className="flex items-center gap-1 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded cursor-pointer"
                    >
                      <span>Nome Esperimento</span>
                      <ArrowUpDown
                        className="w-3 h-3 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    </button>
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-[var(--text-secondary)]"
                  >
                    Descrizione
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--accent-primary)]"
                  >
                    <button
                      onClick={() => handleToggleSort('score')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded cursor-pointer ml-auto"
                    >
                      <span>Score</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--text-secondary)]"
                  >
                    <button
                      onClick={() => handleToggleSort('stdScore')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded cursor-pointer ml-auto"
                    >
                      <span>STD Score</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--text-secondary)]"
                  >
                    <button
                      onClick={() => handleToggleSort('overfittingPercent')}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded cursor-pointer ml-auto"
                    >
                      <span>% Overfit</span>
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--text-secondary)]"
                  >
                    Tempo Train
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--text-secondary)]"
                  >
                    Tempo Inf
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-center text-[var(--text-secondary)]"
                  >
                    Stato
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-semibold text-right text-[var(--text-secondary)]"
                  >
                    Timestamp
                  </th>
                </tr>
              </thead>
              <ExperimentRows
                filteredExperiments={filteredExperiments}
                onInspectExperiment={onInspectExperiment}
              />
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ExperimentRows({
  filteredExperiments,
  onInspectExperiment,
}: {
  filteredExperiments: Experiment[];
  onInspectExperiment: (exp: Experiment) => void;
}) {
  return (
    <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
      {filteredExperiments.map((exp) => {
        const isHighOverfit = exp.overfittingPercent > 3.0;

        return (
          <tr
            key={exp.id}
            tabIndex={0}
            onClick={() => onInspectExperiment(exp)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onInspectExperiment(exp);
              }
            }}
            className="hover:bg-[var(--accent-subtle)] transition-colors cursor-pointer group focus-visible:outline-none focus-visible:bg-[var(--accent-subtle)]"
            aria-label={`Dettagli esperimento ${exp.name}`}
          >
            {/* Nome */}
            <td className="py-3.5 px-4 font-sans font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors whitespace-nowrap">
              <div className="flex items-center gap-1.5">
                <span>{exp.name}</span>
                <ExternalLink
                  className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
              </div>
            </td>

            {/* Descrizione */}
            <td className="py-3.5 px-4 font-sans text-[var(--text-muted)] max-w-xs truncate">
              {exp.description || 'Nessuna descrizione'}
            </td>

            {/* Score */}
            <td className="py-3.5 px-4 text-right font-bold text-[var(--accent-primary)] tabular-nums">
              {exp.score.toFixed(4)}
            </td>

            {/* STD Score: NO +- symbol as requested */}
            <td className="py-3.5 px-4 text-right text-[var(--text-secondary)] tabular-nums">
              {exp.stdScore.toFixed(4)}
            </td>

            {/* % Overfitting - accessible with label/icon so color alone isn't used */}
            <td className="py-3.5 px-4 text-right tabular-nums font-semibold">
              <div className="inline-flex items-center gap-1 justify-end">
                {isHighOverfit ? (
                  <>
                    <AlertTriangle
                      className="w-3 h-3 text-[var(--status-warning-fg)] shrink-0"
                      aria-hidden="true"
                    />
                    <span
                      className="text-[var(--status-warning-fg)]"
                      title="Attenzione: scostamento train/test elevato"
                    >
                      +{exp.overfittingPercent.toFixed(1)}%
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--text-secondary)]">
                    +{exp.overfittingPercent.toFixed(1)}%
                  </span>
                )}
              </div>
            </td>

            {/* Average training time */}
            <td className="py-3.5 px-4 text-right text-[var(--text-secondary)] tabular-nums">
              {exp.avgTrainingTime}
            </td>

            {/* Average inference time */}
            <td className="py-3.5 px-4 text-right text-[var(--text-secondary)] tabular-nums">
              {exp.avgInferenceTime}
            </td>

            {/* Status (text + icon) */}
            <td className="py-3.5 px-4 text-center font-sans">
              <ExperimentStatus
                status={exp.status}
                className="text-[11px] font-medium px-2 py-0.5 rounded-md inline-flex items-center gap-1"
                completedLabel="Completato"
                runningLabel="In corso"
              />
            </td>

            {/* Timestamp */}
            <td className="py-3.5 px-4 text-right text-[var(--text-muted)] text-[11px] tabular-nums whitespace-nowrap">
              {exp.timestamp}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

function filterExperiments(
  experiments: Experiment[],
  filterQuery: string,
  sortField: SortField,
  sortAsc: boolean,
) {
  let list = [...experiments];
  const q = filterQuery.toLowerCase().trim();
  if (q) {
    list = list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        (e.modelAlgorithm && e.modelAlgorithm.toLowerCase().includes(q)),
    );
  }

  list.sort((a, b) => {
    let comparison = 0;
    if (sortField === 'score') comparison = a.score - b.score;
    else if (sortField === 'stdScore') comparison = a.stdScore - b.stdScore;
    else if (sortField === 'overfittingPercent')
      comparison = a.overfittingPercent - b.overfittingPercent;
    else if (sortField === 'timestamp')
      comparison = a.timestamp.localeCompare(b.timestamp);
    else if (sortField === 'name') comparison = a.name.localeCompare(b.name);

    return sortAsc ? comparison : -comparison;
  });

  return list;
}
