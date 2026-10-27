import { Hourglass, LoaderCircle, CircleAlert } from 'lucide-react';
import { Experiment } from '../types/empiric';
export function statusLabel(status: Experiment['status']) {
  return {
    queued: 'In coda',
    running: 'In esecuzione',
    completed: 'Completato',
    stopped: 'Arrestato anticipatamente',
    failed: 'Non riuscito',
    interrupted: 'Interrotto',
  }[status];
}

export function ExperimentIndicator({
  status,
}: {
  status: Experiment['status'];
}) {
  if (status === 'completed') return null;
  const Icon =
    status === 'queued'
      ? Hourglass
      : status === 'running'
        ? LoaderCircle
        : CircleAlert;
  return (
    <span role="img" aria-label={statusLabel(status)}>
      <Icon
        size={18}
        className={status === 'running' ? 'status-spinner' : undefined}
      />
    </span>
  );
}
