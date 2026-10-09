import { Experiment } from '../types/empiric';
export function statusLabel(status: Experiment['status']) {
  return {
    queued: 'In coda',
    running: 'In esecuzione',
    completed: 'Completato',
    failed: 'Non riuscito',
    interrupted: 'Interrotto',
  }[status];
}
