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
          : status}
    </span>
  );
}
