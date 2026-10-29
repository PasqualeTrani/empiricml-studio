import { api } from '../api';

export type JobResult<T> = {
  id: string;
  status: string;
  result: T | null;
  error: string | null;
};

export async function awaitJob<T>(
  job: JobResult<T>,
  signal: AbortSignal,
): Promise<T> {
  while (['queued', 'running'].includes(job.status)) {
    await new Promise<void>((resolve, reject) => {
      const cancel = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', cancel);
        resolve();
      }, 800);
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();
    });
    job = await api<JobResult<T>>(`/jobs/${job.id}`, { signal });
  }
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  if (job.status !== 'completed' || job.result === null)
    throw new Error(job.error || 'Elaborazione interrotta');
  return job.result;
}
