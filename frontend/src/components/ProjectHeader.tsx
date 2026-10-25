import { Database, Brain, BookText, ArrowLeft } from 'lucide-react';
import { Project } from '../types/empiric';
import projectIconUrl from '../assets/empiricml-project-icon.svg';

export type ProjectSection = 'data' | 'ml' | 'knowledge';

interface ProjectHeaderProps {
  project: Project;
  activeSection: ProjectSection;
  onSectionChange: (s: ProjectSection) => void;
  onBack: () => void;
}

const sections: { id: ProjectSection; label: string; icon: typeof Database }[] =
  [
    { id: 'data', label: 'Data', icon: Database },
    { id: 'ml', label: 'Machine Learning', icon: Brain },
    { id: 'knowledge', label: 'Knowledge', icon: BookText },
  ];

export function ProjectHeader({
  project,
  activeSection,
  onSectionChange,
  onBack,
}: ProjectHeaderProps) {
  return (
    <div className="border-b border-ink-700 bg-ink-900/50">
      <div className="px-5 lg:px-8 pt-5 max-w-7xl mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200 transition mb-4 cursor-pointer"
        >
          <ArrowLeft size={16} />
          Tutti i progetti
        </button>
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500/20 to-teal-700/10 border border-teal-500/20 flex items-center justify-center shrink-0">
            <img
              src={projectIconUrl}
              alt=""
              className="w-8 h-8 object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl lg:text-2xl font-bold text-slate-100 tracking-tight">
              {project.name}
            </h1>
            {project.description.trim() && (
              <p className="mt-1 text-sm text-slate-400 max-w-2xl">
                {project.description}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="px-5 lg:px-8 mt-5 max-w-7xl mx-auto">
        <div
          className="flex gap-1 -mb-px overflow-x-auto"
          role="tablist"
          aria-label="Sezioni progetto"
        >
          {sections.map((s) => {
            const Icon = s.icon;
            const isActive = activeSection === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSectionChange(s.id)}
                className={`tab border-b-2 whitespace-nowrap ${
                  isActive
                    ? 'border-teal-500 text-teal-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={16} />
                {s.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
