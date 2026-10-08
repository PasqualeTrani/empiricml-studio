import { formatTimestamp } from './formatTimestamp';
import { cardInteraction } from './cardInteraction';
import { DeleteButton } from './DeleteButton';
import { LaboratoryPillars, cardPillars } from './LaboratoryPillars';
import { Project } from '../types/empiric';
import {
  ChevronLeft,
  Plus,
  FlaskConical,
  TestTube2,
  Calendar,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface Props {
  project: Project;
  onBack: () => void;
  onSelectLab: (labId: string) => void;
  onOpenNewLab: () => void;
  onDeleteLab: (labId: string) => void;
}

export function ProjectDetailView({
  project,
  onBack,
  onSelectLab,
  onOpenNewLab,
  onDeleteLab,
}: Props) {
  return (
    <div className="space-y-6 pb-16">
      {/* Breadcrumb Navigation - with generous hit target */}
      <nav
        aria-label="Percorso di navigazione"
        className="flex items-center gap-2 text-xs text-[var(--text-muted)]"
      >
        <button
          onClick={onBack}
          className="min-h-[36px] px-2 py-1.5 -ml-2 rounded-md hover:text-[var(--accent-primary)] flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>Tutti i Progetti</span>
        </button>
        <span className="text-[var(--border-strong)]" aria-hidden="true">
          /
        </span>
        <span
          className="text-[var(--text-secondary)] font-medium truncate max-w-sm"
          aria-current="page"
        >
          {project.name}
        </span>
      </nav>

      {/* Main Header with Level 1 Typography & One Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-[var(--border-subtle)] gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            {project.name}
          </h1>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            {project.description}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-[var(--text-muted)]">
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" /> Creato
              (UTC) il {formatTimestamp(project.createdAt)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ultima modifica (UTC): {formatTimestamp(project.updatedAt)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[var(--text-secondary)]">
              {project.laboratories.length}{' '}
              {project.laboratories.length === 1 ? 'Laboratorio' : 'Laboratori'}
            </span>
          </div>
        </div>

        {/* The One Primary CTA for this view */}
        <button
          onClick={onOpenNewLab}
          className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-95 rounded-lg transition-all shadow-sm flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Nuovo Laboratorio</span>
        </button>
      </div>

      {/* Laboratories Listing */}
      {project.laboratories.length === 0 ? (
        <div
          role="status"
          className="p-12 text-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] mx-auto">
            <FlaskConical className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Nessun Laboratorio in questo progetto
            </h2>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
              Crea un Laboratorio definendo il Dataset di partenza, il Metodo di
              Validazione empirica, le Metriche da tracciare e il Criterio di
              Comparazione statistica.
            </p>
          </div>
          <button
            onClick={onOpenNewLab}
            className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            + Definisci il Primo Laboratorio
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Laboratori di Benchmark ({project.laboratories.length})
            </h2>
            <span className="text-xs text-[var(--text-muted)]">
              Clicca su un laboratorio per esplorare o registrare esperimenti
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {project.laboratories.map((lab) => {
              const completedExps = lab.experiments.filter(
                (e) => e.status === 'completed',
              ).length;
              const runningExps = lab.experiments.filter(
                (e) => e.status === 'running',
              ).length;

              return (
                <div
                  key={lab.id}
                  {...cardInteraction(() => onSelectLab(lab.id))}
                  className="p-5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-all shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  aria-label={`Apri laboratorio: ${lab.name}`}
                >
                  <div className="space-y-3.5 flex-1 min-w-0">
                    {/* Title & Description */}
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                          {lab.name}
                        </h3>
                      </div>
                      {lab.description && (
                        <p className="text-xs text-[var(--text-muted)] line-clamp-2 max-w-2xl leading-relaxed mt-1">
                          {lab.description}
                        </p>
                      )}
                    </div>

                    {/* 4 Distinctive Pillars of the Laboratory */}
                    <LaboratoryPillars
                      laboratory={lab}
                      presentation={cardPillars}
                    />
                  </div>

                  {/* Experiment count and accessible delete action */}
                  <div className="flex flex-row md:flex-col items-end justify-between gap-3 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]">
                    <div className="text-right">
                      <div className="text-xs font-mono font-semibold text-[var(--text-primary)] flex items-center gap-1.5 justify-end">
                        <TestTube2
                          className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                        <span>
                          {lab.experiments.length}{' '}
                          {lab.experiments.length === 1
                            ? 'Esperimento'
                            : 'Esperimenti'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] mt-1 flex items-center gap-1.5 justify-end">
                        <span className="text-[var(--status-success-fg)] flex items-center gap-1">
                          <CheckCircle2
                            className="w-3 h-3"
                            aria-hidden="true"
                          />
                          {completedExps} completati
                        </span>
                        {runningExps > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--status-warning-fg)] flex items-center gap-1">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              {runningExps} in corso
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <DeleteButton
                        label={`Elimina laboratorio ${lab.name}`}
                        onDelete={() => onDeleteLab(lab.id)}
                        className="min-w-[36px] min-h-[36px] p-2 text-[var(--text-muted)] hover:text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-danger-fg)] flex items-center justify-center"
                      />

                      <span className="hidden md:inline-flex items-center text-xs font-medium text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-transform">
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
