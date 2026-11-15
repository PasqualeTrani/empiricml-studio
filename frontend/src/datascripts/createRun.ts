import { api } from '../api';
import type { Environment } from '../knowledge/ProjectEnvironment';
import { submit } from './requests';
import type { Datascript, Run } from './types';

const pause = () => new Promise((resolve) => setTimeout(resolve, 1500));

export async function createRun(script: Datascript) {
  // Reading this endpoint provisions a missing base environment. Never approve
  // a pending environment replacement or retry a run submission automatically.
  for (;;) {
    const environment = await api<Environment>(
      `/projects/${script.projectId}/python-environment`,
    );
    if (
      environment.activeVersion &&
      environment.operation.status !== 'approved'
    )
      break;
    if (
      ['failed', 'cancelled', 'awaiting-confirmation'].includes(
        environment.operation.status,
      )
    )
      throw new Error(
        environment.operation.error ||
          'Apri Librerie per verificare l’ambiente Python.',
      );
    await pause();
  }
  let run = await submit(script);
  while (['queued', 'running'].includes(run.status)) {
    await pause();
    run = await api<Run>(`/datascript-runs/${run.id}`);
  }
  if (run.status !== 'completed')
    throw new Error(run.error || 'Esecuzione Datascript interrotta.');
  // Completion is published atomically with the Dataset version by the worker.
}
