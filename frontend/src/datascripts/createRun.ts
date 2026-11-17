import { api } from '../api';
import type { Environment } from '../knowledge/ProjectEnvironment';
import { submit } from './requests';
import type { Datascript } from './types';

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
  return submit(script);
}
