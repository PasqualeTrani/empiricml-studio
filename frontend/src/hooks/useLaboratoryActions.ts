import { useRef, useState } from 'react';
import { api } from '../api';
import type { Experiment, Laboratory } from '../types/empiric';

export type BestState = Pick<Laboratory, 'bestExperimentId' | 'bestRevision'>;

export function useLaboratoryActions(
  source: Laboratory,
  onRefresh?: () => void | Promise<void>,
  onBestChanged?: (labId: string, best: BestState) => void,
) {
  const [best, setBest] = useState<BestState & { labId: string }>();
  const [removed, setRemoved] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<Experiment>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const laboratory = {
    ...source,
    ...(best &&
    best.labId === source.id &&
    (best.bestRevision ?? 0) > (source.bestRevision ?? 0)
      ? best
      : {}),
    experiments: source.experiments.filter(
      (item) => !removed.includes(item.id),
    ),
    results: {
      ...source.results,
      rows: source.results.rows.filter(
        (row) =>
          !source.experiments.some(
            (item) =>
              removed.includes(item.id) &&
              item.nativeExperimentId === row.experiment_id,
          ),
      ),
    },
  };
  const accept = (next: BestState) => {
    setBest({
      bestExperimentId: next.bestExperimentId,
      bestRevision: next.bestRevision,
      labId: source.id,
    });
    onBestChanged?.(source.id, next);
  };
  const designate = async (experiment: Experiment) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      accept(
        await api<BestState>(`/laboratories/${source.id}/best-experiment`, {
          method: 'PUT',
          body: JSON.stringify({ experimentId: experiment.id }),
        }),
      );
      await onRefresh?.();
    } catch (failure) {
      setError(String(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!deleting) return;
    await api(`/records/${deleting.id}`, { method: 'DELETE' });
    setRemoved((current) => [...current, deleting.id]);
    // Read the server revision: deletion may follow a concurrent designation.
    const saved = await api<Laboratory>(`/laboratories/${source.id}`);
    accept(saved);
    setDeleting(undefined);
    await onRefresh?.();
  };
  return { laboratory, busy, error, deleting, setDeleting, designate, remove };
}
