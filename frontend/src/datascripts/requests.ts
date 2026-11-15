import { post } from '../api';
import type { Datascript, Run } from './types';

export function submit(script: Datascript) {
  return post<Run>(`/datascripts/${script.id}/runs`, {
    revision: script.revision,
  });
}
