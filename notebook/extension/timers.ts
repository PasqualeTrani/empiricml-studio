import type { NotebookPanel } from '@jupyterlab/notebook';
import type { KernelMessage } from '@jupyterlab/services';
import { ACTIVE, renderTimers, type Timing } from './cellTimers';

class ExecutionTimers {
  timings = new Map<string, Timing>();
  serverOffset = 0;
  kernel = '';
  disposed = false;
  pending: Promise<void> | null = null;
  constructor(
    private panel: NotebookPanel,
    private base: string,
  ) {}

  connect() {
    const kernel = this.panel.sessionContext.session?.kernel;
    if (!kernel || kernel.id === this.kernel) return;
    this.kernel = kernel.id;
    kernel.anyMessage.connect((_, { direction, msg }) =>
      this.message(direction, msg),
    );
    kernel.statusChanged.connect((_, status) => {
      if (['dead', 'restarting', 'autorestarting'].includes(status))
        this.interrupt();
    });
  }

  message(direction: string, msg: KernelMessage.IMessage) {
    if (direction !== 'send' || msg.header.msg_type !== 'execute_request')
      return;
    const cell = msg.metadata.cellId;
    if (typeof cell === 'string')
      this.timings.set(cell, {
        request: msg.header.msg_id,
        cell,
        kernel: this.kernel,
        status: 'queued',
      });
  }

  interrupt() {
    for (const [cell, timing] of this.timings) {
      if (ACTIVE.has(timing.status))
        this.timings.set(cell, {
          ...timing,
          status: 'interrupted',
          duration: undefined,
        });
    }
  }

  reconcile(timings: Record<string, Timing>) {
    for (const timing of Object.values(timings)) {
      const previous = this.timings.get(timing.cell);
      if (
        previous &&
        previous.request !== timing.request &&
        previous.status === 'queued'
      )
        continue;
      this.timings.set(timing.cell, { ...timing, kernel: this.kernel });
    }
  }

  refresh() {
    this.connect();
    if (!this.kernel || this.disposed) return Promise.resolve();
    if (!this.pending)
      this.pending = this.fetch().finally(() => {
        this.pending = null;
      });
    return this.pending;
  }

  async fetch() {
    try {
      const response = await fetch(`${this.base}studio/timings/${this.kernel}`);
      if (!response.ok || this.disposed) return;
      const data = (await response.json()) as {
        now: number;
        timings: Record<string, Timing>;
      };
      this.serverOffset = data.now * 1000 - Date.now();
      this.reconcile(data.timings);
    } catch {
      // The next poll reconstructs timing after a temporary disconnection.
    }
  }

  async flush() {
    await this.pending;
    await this.refresh();
    renderTimers(this.panel, this);
  }
}

export function installTimers(panel: NotebookPanel, base: string) {
  const timers = new ExecutionTimers(panel, base);
  const clock = setInterval(() => renderTimers(panel, timers), 100);
  const poll = setInterval(() => {
    void timers.refresh();
  }, 500);
  void timers.refresh();
  panel.disposed.connect(() => {
    timers.disposed = true;
    clearInterval(clock);
    clearInterval(poll);
  });
  return () => timers.flush();
}
