import type { NotebookPanel } from '@jupyterlab/notebook';

export type Timing = {
  request: string;
  cell: string;
  started?: number;
  duration?: number;
  status: string;
  kernel?: string;
};
export const ACTIVE = new Set(['queued', 'running']);

export function renderTimers(
  panel: NotebookPanel,
  state: { timings: Map<string, Timing>; kernel: string; serverOffset: number },
) {
  for (const cell of panel.content.widgets) {
    if (cell.model.type !== 'code') continue;
    let timing =
      state.timings.get(cell.model.id) ??
      (cell.model.getMetadata('studio_execution') as Timing | undefined);
    if (!timing) continue;
    if (
      state.kernel &&
      timing.kernel !== state.kernel &&
      ACTIVE.has(timing.status)
    )
      timing = { ...timing, status: 'interrupted', duration: undefined };
    let element = cell.node.querySelector<HTMLDivElement>('.studio-cell-timer');
    if (!element) {
      element = document.createElement('div');
      element.className = 'studio-cell-timer';
      element.setAttribute('role', 'timer');
      cell.node.append(element);
    }
    element.textContent = timerText(timing, state.serverOffset);
    if (
      JSON.stringify(cell.model.getMetadata('studio_execution')) !==
      JSON.stringify(timing)
    )
      cell.model.setMetadata('studio_execution', timing);
  }
}

export function timerText(timing: Timing, serverOffset: number) {
  const duration =
    timing.status === 'running' && timing.started
      ? Math.max(0, (Date.now() + serverOffset) / 1000 - timing.started)
      : timing.duration;
  const label =
    (
      {
        queued: 'In coda',
        running: 'In esecuzione',
        ok: 'Conclusa',
        error: 'Errore',
        interrupted: 'Interrotta',
        abort: 'Interrotta',
        aborted: 'Interrotta',
      } as Record<string, string>
    )[timing.status] || timing.status;
  return `${label}${duration === undefined ? '' : ` · ${duration.toFixed(1)} s`}`;
}
