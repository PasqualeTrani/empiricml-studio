import { ProjectDatasets } from '../etl/ProjectDatasets';
import { ProjectData } from '../etl/ProjectData';
import '../etl/etl.css';
import type { Etl } from '../etl/types';
import { lazy, Suspense, useRef, useState } from 'react';
import { TestDatasetModal } from './TestDatasetModal';
import { formatTimestamp } from './formatTimestamp';
import { DeleteButton } from './DeleteButton';
import { LaboratoryPillars, cardPillars } from './LaboratoryPillars';
import { EmptyState } from './EmptyState';
import { Laboratory, Project } from '../types/empiric';
import {
  ChevronLeft,
  Folder,
  Plus,
  FlaskConical,
  TestTube as TestTube2,
  Calendar,
  ArrowRight,
  CircleCheck as CheckCircle2,
  Clock,
} from 'lucide-react';

const EtlEditor = lazy(() =>
  import('../etl/EtlEditor').then((module) => ({ default: module.EtlEditor })),
);

interface Props {
  project: Project;
  onBack: () => void;
  onRefresh?: () => void | Promise<void>;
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
  onRefresh,
}: Props) {
  const [section, setSection] = useState<
    'laboratories' | 'etls' | 'connectors' | 'datasets'
  >('laboratories');
  const [etl, setEtl] = useState<Etl | null>(null);
  const [attaching, setAttaching] = useState<Laboratory>();
  const [attached, setAttached] = useState<Record<string, Laboratory>>({});
  const detailsButton = useRef<HTMLButtonElement | null>(null);
  if (etl)
    return (
      <Suspense fallback={<p role="status">Caricamento editor ETL…</p>}>
        <EtlEditor
          key={etl.id}
          initial={etl}
          projectName={project.name}
          onClose={() => {
            setEtl(null);
            void onRefresh?.();
          }}
        />
      </Suspense>
    );
  return (
    <>
      {attaching && (
        <TestDatasetModal
          laboratory={attaching}
          onClose={() => setAttaching(undefined)}
          onAttached={(saved) => {
            setAttached((current) => ({ ...current, [saved.id]: saved }));
            setAttaching(undefined);
            requestAnimationFrame(() => detailsButton.current?.focus());
            void onRefresh?.();
          }}
        />
      )}
      <div className="project-view space-y-6 pb-16">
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
        <div className="project-heading flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-[var(--border-subtle)] gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              {project.name}
            </h1>
            {project.description.trim() && (
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {project.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" /> Creato
                il {formatTimestamp(project.createdAt)}
              </span>
              <span aria-hidden="true">·</span>
              <span>Ultima modifica: {formatTimestamp(project.updatedAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[var(--text-secondary)]">
                {project.laboratories.length}{' '}
                {project.laboratories.length === 1
                  ? 'Laboratorio'
                  : 'Laboratori'}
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

        <nav className="project-sections" aria-label="Sezioni progetto">
          <button
            aria-pressed={section === 'laboratories'}
            onClick={() => setSection('laboratories')}
          >
            Laboratori ({project.laboratories.length})
          </button>
          <button
            aria-pressed={section === 'etls'}
            onClick={() => setSection('etls')}
          >
            ETL ({project.etls?.length || 0})
          </button>
          <button
            aria-pressed={section === 'connectors'}
            onClick={() => setSection('connectors')}
          >
            Connettori ({project.connectors?.length || 0})
          </button>
          <button
            aria-pressed={section === 'datasets'}
            onClick={() => setSection('datasets')}
          >
            Dataset
          </button>
        </nav>
        {section === 'datasets' && (
          <ProjectDatasets
            projectId={project.id}
            onOpen={setEtl}
            onRefresh={onRefresh}
          />
        )}
        {(section === 'etls' || section === 'connectors') && (
          <ProjectData
            projectId={project.id}
            section={section}
            onOpen={setEtl}
            onRefresh={onRefresh}
          />
        )}
        <div hidden={section !== 'laboratories'}>
          {/* Laboratories Listing */}
          {project.laboratories.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title="Nessun Laboratorio in questo progetto"
              description="Crea un Laboratorio definendo il Dataset di partenza, il Metodo di Validazione empirica, le Metriche da tracciare e il Criterio di Comparazione statistica."
              action={{
                label: '+ Definisci il Primo Laboratorio',
                onClick: onOpenNewLab,
              }}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Laboratori
                </h2>
                <span className="text-xs text-[var(--text-muted)]">
                  Usa “Visualizza dettagli” per esplorare o registrare
                  esperimenti
                </span>
              </div>

              <div className="laboratory-grid">
                {project.laboratories.map((original) => {
                  const lab = attached[original.id]
                    ? {
                        ...original,
                        testDatasetId: attached[original.id].testDatasetId,
                        testDatasetName: attached[original.id].testDatasetName,
                      }
                    : original;
                  const completedExps = lab.experiments.filter(
                    (e) => e.status === 'completed',
                  ).length;
                  const runningExps = lab.experiments.filter(
                    (e) => e.status === 'running',
                  ).length;

                  return (
                    <div
                      key={lab.id}
                      className="laboratory-card p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3.5 flex-1 min-w-0">
                        {/* Title & Description */}
                        <div>
                          <div className="laboratory-card-heading flex items-center justify-between gap-2">
                            <span className="folder-icon">
                              <Folder aria-hidden="true" />
                            </span>
                            <h3 className="text-base font-semibold text-[var(--text-primary)] truncate">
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
                      <div className="flex flex-wrap items-end justify-between gap-3 shrink-0 pt-3 border-t border-[var(--border-subtle)]">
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
                                  <Clock
                                    className="w-3 h-3"
                                    aria-hidden="true"
                                  />
                                  {runningExps} in corso
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="card-actions">
                          <button
                            type="button"
                            className="project-open"
                            onClick={() => onSelectLab(lab.id)}
                          >
                            Visualizza dettagli{' '}
                            <ArrowRight size={22} aria-hidden="true" />
                          </button>
                          <div className="laboratory-secondary-actions">
                            {lab.testDatasetId ? (
                              <span
                                className="text-xs text-[var(--text-muted)]"
                                title="Associazione immutabile"
                              >
                                Test set: {lab.testDatasetName}
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="test-set-action"
                                aria-label="Aggiungi test set"
                                onClick={(event) => {
                                  detailsButton.current =
                                    event.currentTarget
                                      .closest('.card-actions')
                                      ?.querySelector<HTMLButtonElement>(
                                        '.project-open',
                                      ) || null;
                                  setAttaching(lab);
                                }}
                              >
                                <Plus size={20} aria-hidden="true" /> Test set
                              </button>
                            )}
                            <DeleteButton
                              label={`Elimina laboratorio ${lab.name}`}
                              onDelete={() => onDeleteLab(lab.id)}
                              className="card-delete"
                              text="Elimina"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
