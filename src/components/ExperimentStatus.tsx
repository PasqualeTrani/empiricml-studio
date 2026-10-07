import { CheckCircle2, Clock } from 'lucide-react';
import { Experiment } from '../types/empiric';
export function ExperimentStatus({
  status,
  className,
  completedLabel,
  runningLabel,
}: {
  status: Experiment['status'];
  className: string;
  completedLabel: string;
  runningLabel: string;
}) {
  const presentation =
    status === 'completed'
      ? {
          Icon: CheckCircle2,
          color:
            'text-[var(--status-success-fg)] bg-[var(--status-success-bg)]',
          icon: 'w-3.5 h-3.5 text-[var(--status-success-fg)]',
          label: completedLabel,
        }
      : {
          Icon: Clock,
          color:
            'text-[var(--status-warning-fg)] bg-[var(--status-warning-bg)]',
          icon: 'w-3.5 h-3.5 text-[var(--status-warning-fg)] motion-safe:animate-spin',
          label: runningLabel,
        };
  return (
    <span className={`${className} ${presentation.color}`}>
      <presentation.Icon className={presentation.icon} aria-hidden="true" />
      <span>{presentation.label}</span>
    </span>
  );
}
