import { formatTimestamp } from './formatTimestamp';
import { SearchField, projectSearch } from './SearchField';
import { cardInteraction } from './cardInteraction';
import { DeleteButton } from './DeleteButton';
import { useState, useMemo } from 'react';
import { Project } from '../types/empiric';
import {
  Calendar,
  Atom,
  FlaskConical,
  Clock,
  CheckCircle2,
  TestTube2,
  Plus,
  ArrowRight,
} from 'lucide-react';

interface Props {
  projects: Project[];
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onDeleteProject: (projectId: string) => void;
}

export function ProjectsView({
  projects,
  onSelectProject,
  onOpenNewProject,
  onDeleteProject,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProjects = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return projects;
    return projects.filter((p) => {
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.laboratories.some(
          (lab) =>
            lab.name.toLowerCase().includes(q) ||
            lab.datasetName.toLowerCase().includes(q),
        )
      );
    });
  }, [projects, searchQuery]);

  return (
    <div className="space-y-6 pb-16">
      {/* View Header with Clear Hierarchy */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Progetti di Machine Learning
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1.5 max-w-2xl leading-relaxed">
            Monitora i laboratori di benchmark empirico, i protocolli di
            validazione e le metriche statistiche comparative.
          </p>
        </div>

        {/* Primary CTA (prominent on desktop & mobile) */}
        <button
          onClick={onOpenNewProject}
          className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] rounded-lg transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Nuovo Progetto</span>
        </button>
      </div>

      {/* Search and Filter Bar with Status Text */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchField
          presentation={projectSearch}
          value={searchQuery}
          onChange={setSearchQuery}
        />

        {/* System status: Filter count feedback */}
        <div className="text-xs font-mono text-[var(--text-muted)] shrink-0 self-center">
          <span>{filteredProjects.length}</span> di{' '}
          <span>{projects.length}</span> progetti mostrati
        </div>
      </div>

      {/* Projects Grid or Empty State */}
      {filteredProjects.length === 0 ? (
        <div
          role="status"
          className="p-12 text-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] mx-auto">
            <Atom className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {searchQuery
                ? 'Nessun risultato trovato'
                : 'Nessun progetto registrato'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
              {searchQuery
                ? `Nessun progetto corrisponde alla ricerca "${searchQuery}". Prova con un termine diverso oppure svuota il filtro.`
                : 'Inizia creando il tuo primo progetto di validazione per strutturare dataset e benchmark empirici.'}
            </p>
          </div>
          {searchQuery ? (
            <button
              onClick={() => setSearchQuery('')}
              className="min-h-[44px] px-4 py-2.5 text-xs font-semibold rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] transition-colors cursor-pointer"
            >
              Azzera ricerca
            </button>
          ) : (
            <button
              onClick={onOpenNewProject}
              className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              + Crea il primo Progetto
            </button>
          )}
        </div>
      ) : (
        <ProjectCards
          filteredProjects={filteredProjects}
          onSelectProject={onSelectProject}
          onDeleteProject={onDeleteProject}
        />
      )}
    </div>
  );
}

function ProjectCards({
  filteredProjects,
  onSelectProject,
  onDeleteProject,
}: {
  filteredProjects: Project[];
  onSelectProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {filteredProjects.map((project) => {
        const totalLabs = project.laboratories.length;
        const allExperiments = project.laboratories.flatMap(
          (l) => l.experiments,
        );
        const totalExperiments = allExperiments.length;
        const completedExperiments = allExperiments.filter(
          (e) => e.status === 'completed',
        ).length;
        const runningExperiments = allExperiments.filter(
          (e) => e.status === 'running',
        ).length;

        return (
          <div
            key={project.id}
            {...cardInteraction(() => onSelectProject(project.id))}
            className="group relative flex flex-col justify-between rounded-xl border transition-all duration-200 cursor-pointer overflow-hidden p-5 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label={`Apri progetto: ${project.name}`}
          >
            {/* Accent line on hover */}
            <div
              className="absolute top-0 inset-x-0 h-[2px] bg-[var(--accent-primary)] opacity-0 group-hover:opacity-100 transition-opacity"
              aria-hidden="true"
            />

            <div className="space-y-3.5">
              {/* Top Metadata Row: Date & Accessible Delete Action */}
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Aggiornato (UTC): {formatTimestamp(project.updatedAt)}
                  </span>
                </div>

                <DeleteButton
                  label={`Elimina progetto ${project.name}`}
                  onDelete={() => onDeleteProject(project.id)}
                  className="min-w-[36px] min-h-[36px] p-2 text-[var(--text-muted)] hover:text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-danger-fg)] cursor-pointer flex items-center justify-center"
                />
              </div>

              {/* Project Title (Level 2 Hierarchy) & Description (Level 3) */}
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors line-clamp-1">
                  {project.name}
                </h2>
                <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                  {project.description}
                </p>
              </div>
            </div>

            {/* Footer: laboratory and experiment counts */}
            <div className="mt-5 pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
              {/* Laboratori Count */}
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                  <FlaskConical
                    className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <span>Laboratori</span>
                </div>
                <span className="font-mono font-bold text-[var(--accent-primary)] tabular-nums text-xs">
                  {totalLabs}
                </span>
              </div>

              {/* Experiment count with accessible breakdown (text + icon) */}
              <div className="flex items-center justify-between text-xs pt-0.5">
                <div className="flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                  <TestTube2
                    className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <span>Esperimenti</span>
                </div>
                <div className="font-mono text-[11px] flex items-center gap-2">
                  <span className="text-[var(--text-primary)] font-bold tabular-nums">
                    {totalExperiments}
                  </span>
                  <span
                    className="text-[var(--border-strong)]"
                    aria-hidden="true"
                  >
                    ·
                  </span>
                  <span
                    className="text-[var(--status-success-fg)] flex items-center gap-1"
                    title={`${completedExperiments} completati`}
                  >
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    <span>{completedExperiments} completati</span>
                  </span>
                  {runningExperiments > 0 && (
                    <>
                      <span
                        className="text-[var(--border-strong)]"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                      <span
                        className="text-[var(--status-warning-fg)] flex items-center gap-1"
                        title={`${runningExperiments} in corso`}
                      >
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>{runningExperiments} in corso</span>
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Open Affordance */}
              <div className="pt-2 flex items-center justify-end text-[11px] font-semibold text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-transform">
                <span className="inline-flex items-center gap-1">
                  Visualizza dettagli{' '}
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
