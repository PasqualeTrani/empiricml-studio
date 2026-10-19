import { formatTimestamp } from './formatTimestamp';
import { SearchField, projectSearch } from './SearchField';
import { cardInteraction } from './cardInteraction';
import { CardMenu } from './CardMenu';
import { EmptyState } from './EmptyState';
import { WorkspaceStats } from './WorkspaceStats';
import { useState, useMemo } from 'react';
import { Project } from '../types/empiric';
import {
  Calendar,
  Folder,
  LayoutGrid,
  List,
  Atom,
  FlaskConical,
  Clock,
  CircleCheck as CheckCircle2,
  TestTube as TestTube2,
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
  const [list, setList] = useState(false);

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
    <div className="projects-view space-y-6 pb-16">
      {/* View Header with Clear Hierarchy */}
      <div className="projects-heading flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-[var(--border-subtle)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Progetti <span>di</span> Machine Learning
          </h1>
          <p>
            Organizza i tuoi progetti, esplora i laboratori e analizza i
            risultati dei tuoi esperimenti.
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

      {/* Workspace-at-a-glance stats */}
      <WorkspaceStats projects={projects} />

      {/* Search and Filter Bar with Status Text */}
      <div className="projects-toolbar flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
        <div
          className="view-toggle"
          role="group"
          aria-label="Visualizzazione progetti"
        >
          <button
            type="button"
            aria-label="Vista griglia"
            aria-pressed={!list}
            onClick={() => setList(false)}
          >
            <LayoutGrid size={22} />
          </button>
          <button
            type="button"
            aria-label="Vista elenco"
            aria-pressed={list}
            onClick={() => setList(true)}
          >
            <List size={22} />
          </button>
        </div>
      </div>

      {/* Projects Grid or Empty State */}
      {filteredProjects.length === 0 ? (
        <EmptyState
          icon={Atom}
          title={
            searchQuery
              ? 'Nessun risultato trovato'
              : 'Nessun progetto registrato'
          }
          description={
            searchQuery
              ? `Nessun progetto corrisponde alla ricerca "${searchQuery}". Prova con un termine diverso oppure svuota il filtro.`
              : 'Inizia creando il tuo primo progetto di validazione per strutturare dataset e benchmark empirici.'
          }
          action={
            searchQuery
              ? undefined
              : { label: '+ Crea il primo Progetto', onClick: onOpenNewProject }
          }
          secondaryAction={
            searchQuery
              ? { label: 'Azzera ricerca', onClick: () => setSearchQuery('') }
              : undefined
          }
        />
      ) : (
        <ProjectCards
          list={list}
          filteredProjects={filteredProjects}
          onSelectProject={onSelectProject}
          onDeleteProject={onDeleteProject}
        />
      )}
    </div>
  );
}

function ProjectCards({
  list,
  filteredProjects,
  onSelectProject,
  onDeleteProject,
}: {
  list: boolean;
  filteredProjects: Project[];
  onSelectProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}) {
  return (
    <div className={`project-grid${list ? ' project-list' : ''}`}>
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
            className="project-card group relative flex flex-col justify-between rounded-xl border transition-all duration-200 cursor-pointer overflow-hidden p-5 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label={`Apri progetto: ${project.name}`}
          >
            {/* Accent line on hover */}
            <div
              className="absolute top-0 inset-x-0 h-[2px] bg-[var(--accent-primary)] opacity-0 group-hover:opacity-100 transition-opacity"
              aria-hidden="true"
            />

            <div className="project-card-heading">
              <span className="folder-icon">
                <Folder aria-hidden="true" />
              </span>
              <div className="project-card-identity">
                <h2>{project.name}</h2>
                <p className="project-date">
                  <Calendar size={20} aria-hidden="true" /> Aggiornato:{' '}
                  {formatTimestamp(project.updatedAt)}
                </p>
                {project.description.trim() && <p>{project.description}</p>}

                {/* Laboratory name chips (visual only) */}
                {project.laboratories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {project.laboratories.slice(0, 3).map((lab) => (
                      <span
                        key={lab.id}
                        className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--text-muted)] max-w-40 truncate"
                      >
                        {lab.name}
                      </span>
                    ))}
                    {project.laboratories.length > 3 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--accent-primary)]">
                        +{project.laboratories.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <CardMenu
                name={`progetto ${project.name}`}
                onOpen={() => onSelectProject(project.id)}
                onDelete={() => onDeleteProject(project.id)}
              />
            </div>

            {/* Footer: laboratory and experiment counts */}
            <div className="project-card-summary">
              {/* Laboratori Count */}
              <div className="project-stat">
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
              <div className="project-stat">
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
            </div>
            <button
              type="button"
              className="project-open"
              onClick={(event) => {
                event.stopPropagation();
                onSelectProject(project.id);
              }}
              onKeyDown={(event) => event.stopPropagation()}
            >
              Visualizza dettagli <ArrowRight size={22} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
