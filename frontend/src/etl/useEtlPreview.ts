import {
  useEffect,
  useRef,
  useState,
  type RefObject,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { api, post } from '../api';
import { schemaDefinition } from './useEtlSchemas';
import type { EtlDefinition, EtlJob, EtlPreview } from './types';

type PreviewState = {
  signature: string;
  nodeId: string;
  phase: EtlJob['status'] | 'submitting';
  job?: EtlJob;
  data?: EtlPreview;
  error?: string;
};
const pending = (phase: PreviewState['phase']) =>
  ['submitting', 'queued', 'running'].includes(phase);
function received(
  job: EtlJob,
  signature: string,
  nodeId: string,
): PreviewState {
  return {
    signature,
    nodeId,
    phase: job.status,
    job,
    data: job.status === 'completed' ? (job.result as EtlPreview) : undefined,
    error: job.error || undefined,
  };
}

export function useEtlPreview(
  id: string,
  definition: EtlDefinition,
  versions: string,
  notebookId?: string,
) {
  const signature = JSON.stringify([schemaDefinition(definition), versions]);
  const current = useRef(signature);
  current.current = signature;
  const generation = useRef(0);
  const [state, setState] = useState<PreviewState>();
  const active = state?.signature === signature ? state : undefined;
  useEffect(() => {
    generation.current++;
    return () => {
      generation.current++;
    };
  }, [signature]);
  usePreviewJob(active, current, generation, setState);

  async function submit(etl: unknown, nodeId: string) {
    const sequence = ++generation.current;
    const isCurrent = () =>
      sequence === generation.current && current.current === signature;
    setState({ signature, nodeId, phase: 'submitting' });
    try {
      const job = await submitPreview({
        id,
        notebookId,
        definition,
        etl,
        nodeId,
      });
      if (isCurrent()) setState(received(job, signature, nodeId));
      return true;
    } catch (error) {
      if (isCurrent())
        setState({ signature, nodeId, phase: 'failed', error: String(error) });
      return false;
    }
  }
  return {
    signature,
    submit,
    error: active?.error || '',
    loading: !!active && pending(active.phase),
    preview: active?.data
      ? { data: active.data, signature, nodeId: active.nodeId }
      : null,
    job: active?.job
      ? { job: active.job, signature, nodeId: active.nodeId }
      : null,
  };
}

function usePreviewJob(
  active: PreviewState | undefined,
  current: RefObject<string>,
  generation: RefObject<number>,
  setState: Dispatch<SetStateAction<PreviewState | undefined>>,
) {
  useEffect(() => {
    if (!active?.job || !pending(active.phase)) return;
    const sequence = generation.current;
    const controller = new AbortController();
    const isCurrent = () =>
      !controller.signal.aborted &&
      sequence === generation.current &&
      current.current === active.signature;
    const timer = setTimeout(() => {
      void api<EtlJob>(`/jobs/${active.job!.id}`, { signal: controller.signal })
        .then((job) => {
          if (isCurrent())
            setState(received(job, active.signature, active.nodeId));
        })
        .catch((error) => {
          if (isCurrent())
            setState({ ...active, phase: 'failed', error: String(error) });
        });
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, current, generation, setState]);
}

function submitPreview({
  id,
  notebookId,
  definition,
  etl,
  nodeId,
}: {
  id: string;
  notebookId?: string;
  definition: EtlDefinition;
  etl: unknown;
  nodeId: string;
}) {
  return post<EtlJob>(
    notebookId ? `/diagrams/${notebookId}/previews` : `/etls/${id}/previews`,
    notebookId ? { definition, nodeId } : { etl, nodeId },
  );
}
