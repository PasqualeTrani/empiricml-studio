import { useState, useMemo } from 'react';
import { Plus, Calendar, Trash2, Search, FolderPlus } from 'lucide-react';
import { Project } from '../types/empiric';
import projectIconUrl from '../assets/empiricml-project-icon.svg';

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
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [projects, search]);

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Hero header */}
      <div className="relative overflow-hidden border-b border-ink-700">
        <div className="absolute inset-0 grid-pattern opacity-60" />
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-amber-500/5 blur-3xl" />
        <div className="relative px-5 lg:px-8 py-14 lg:py-20 max-w-7xl mx-auto">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div>
              <h1 className="text-3xl lg:text-4xl font-bold text-slate-100 tracking-tight">
                I tuoi progetti
              </h1>
              <p className="mt-2 text-slate-400 max-w-xl">
                Esplora, sperimenta e metti in produzione modelli di machine
                learning con il rigore del metodo scientifico.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenNewProject}
              className="btn-primary group shrink-0"
            >
              <Plus
                size={18}
                className="transition group-hover:rotate-90 duration-300"
              />
              Nuovo progetto
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="px-5 lg:px-8 py-8 max-w-7xl mx-auto">
        {projects.length > 0 && (
          <div className="flex items-center gap-3 mb-6">
            <div className="relative flex-1 max-w-sm">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="search"
                aria-label="Cerca progetto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cerca progetto..."
                className="input pl-9"
              />
            </div>
            <span className="text-sm text-slate-500">
              {filtered.length} progetti
            </span>
          </div>
        )}

        {filtered.length === 0 && projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center animate-fade-in">
            <div className="flex items-center justify-center w-20 h-20 rounded-2xl bg-ink-800 border border-ink-700 mb-6">
              <FolderPlus size={36} className="text-slate-500" />
            </div>
            <h3 className="text-xl font-semibold text-slate-200">
              Nessun progetto ancora
            </h3>
            <p className="mt-2 max-w-sm text-slate-400">
              Crea il tuo primo progetto per iniziare a costruire pipeline dati,
              esperimenti ML e dashboard esplorative.
            </p>
            <button
              type="button"
              onClick={onOpenNewProject}
              className="btn-primary group mt-6"
            >
              <Plus
                size={18}
                className="transition group-hover:rotate-90 duration-300"
              />
              Crea il primo progetto
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-slate-400">
            Nessun risultato per "{search}".
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((project, idx) => (
              <div
                key={project.id}
                className="project-card group card-hover animate-slide-up cursor-pointer relative"
                style={{
                  animationDelay: `${idx * 50}ms`,
                  animationFillMode: 'backwards',
                }}
                onClick={() => onSelectProject(project.id)}
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-teal-500/20 to-teal-700/10 border border-teal-500/20 flex items-center justify-center shrink-0">
                        <img
                          src={projectIconUrl}
                          alt=""
                          className="w-7 h-7 object-contain"
                        />
                      </div>
                      <h3 className="font-semibold text-slate-100 group-hover:text-teal-300 transition-colors">
                        {project.name}
                      </h3>
                    </div>
                  </div>
                  <p className="text-sm text-slate-400 line-clamp-3 min-h-[3.75rem]">
                    {project.description}
                  </p>

                  <div className="flex items-center gap-4 mt-4 pt-4 border-t border-ink-700">
                    <span className="flex items-center gap-1.5 text-xs text-slate-500 ml-auto">
                      <Calendar size={12} />
                      {new Date(project.createdAt).toLocaleDateString('it-IT', {
                        day: 'numeric',
                        month: 'short',
                        year: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteProject(project.id);
                  }}
                  className="absolute top-3 right-3 p-2 rounded-lg text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-error/10 hover:text-error transition-all duration-200 cursor-pointer"
                  aria-label={`Elimina progetto ${project.name}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
