import {
  Activity,
  FlaskConical,
  FolderKanban,
  TestTube as TestTube2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Experiment, Project } from '../types/empiric';

export function WorkspaceStats({ projects }: { projects: Project[] }) {
  if (!projects.length) return null;
  const laboratories = projects.flatMap((p) => p.laboratories);
  const experiments = laboratories.flatMap((l) => l.experiments);
  const active = experiments.filter(
    (e: Experiment) => e.status === 'queued' || e.status === 'running',
  ).length;
  const items: { icon: LucideIcon; label: string; value: number }[] = [
    { icon: FolderKanban, label: 'Progetti', value: projects.length },
    { icon: FlaskConical, label: 'Laboratori', value: laboratories.length },
    { icon: TestTube2, label: 'Esperimenti', value: experiments.length },
    { icon: Activity, label: 'In esecuzione', value: active },
  ];
  return (
    <div className="stats-strip">
      {items.map(({ icon: Icon, label, value }) => (
        <div
          key={label}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-2xs"
        >
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
            <Icon
              className="w-3.5 h-3.5 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            {label}
          </div>
          <div
            className={`mt-1 font-mono font-bold text-xs tabular-nums ${
              label === 'In esecuzione' && value > 0
                ? 'text-[var(--status-warning-fg)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {value}
          </div>
        </div>
      ))}
    </div>
  );
}
