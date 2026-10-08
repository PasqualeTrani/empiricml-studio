import { Experiment } from '../types/empiric';
export function ExperimentStatus({
  status,
  className,
  completedLabel,
  runningLabel,
}: {
  status: Experiment['status'];
  className?: string;
  completedLabel: string;
  runningLabel: string;
}) {
  return (
    <span className={className}>
      {status === 'completed'
        ? completedLabel
        : status === 'running'
          ? runningLabel
          : statusLabel(status)}
    </span>
  );
}

export function statusLabel(status: Experiment['status']) {
  return {
    queued: 'In coda',
    running: 'In esecuzione',
    completed: 'Completato',
    failed: 'Non riuscito',
    interrupted: 'Interrotto',
  }[status];
}
