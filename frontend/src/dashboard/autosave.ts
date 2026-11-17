import { api, ApiError } from '../api';
import type { Dashboard } from './types';

const payload = (value: Dashboard) => ({
  title: value.title,
  description: value.description || '',
  draft: value.draft,
});
type State = {
  value: Dashboard;
  status: 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';
  error: string;
};
type Write = (
  value: Dashboard,
  revision: number,
  mutationId: string,
) => Promise<Dashboard>;
const writer: Write = (value, revision, mutationId) =>
  api(`/dashboards/${value.id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload(value), revision, mutationId }),
  });

export class DashboardAutosave {
  state: State;
  private saved: string;
  private revision: number;
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<boolean>;
  private uncertain?: {
    value: Dashboard;
    revision: number;
    mutationId: string;
  };
  constructor(
    initial: Dashboard,
    private write: Write = writer,
  ) {
    this.state = { value: initial, status: 'saved', error: '' };
    this.saved = JSON.stringify(payload(initial));
    this.revision = initial.revision;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      clearTimeout(this.timer);
    };
  };
  snapshot = () => this.state;
  get needsProtection() {
    return (
      !!this.uncertain ||
      this.saved !== JSON.stringify(payload(this.state.value)) ||
      !!this.pending
    );
  }
  private notify(update: Partial<State>) {
    this.state = { ...this.state, ...update };
    this.listeners.forEach((listener) => listener());
  }
  edit(value: Dashboard) {
    const blocked = ['error', 'conflict'].includes(this.state.status);
    this.notify({ value, status: blocked ? this.state.status : 'dirty' });
    clearTimeout(this.timer);
    if (!blocked) this.timer = setTimeout(() => void this.flush(), 600);
  }
  accept(value: Dashboard) {
    this.saved = JSON.stringify(payload(value));
    this.revision = value.revision;
    this.notify({ value, status: 'saved', error: '' });
  }
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer);
    if (this.state.status === 'conflict') return Promise.resolve(false);
    if (this.pending) return this.pending;
    this.pending = this.drain().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  };
  private async drain() {
    while (
      this.uncertain ||
      this.saved !== JSON.stringify(payload(this.state.value))
    ) {
      const attempt = this.uncertain ?? {
        value: this.state.value,
        revision: this.revision,
        mutationId: crypto.randomUUID(),
      };
      this.uncertain = attempt;
      this.notify({ status: 'saving', error: '' });
      try {
        const response = await this.write(
          attempt.value,
          attempt.revision,
          attempt.mutationId,
        );
        this.uncertain = undefined;
        this.saved = JSON.stringify(payload(attempt.value));
        this.revision = response.revision;
        this.notify({
          value: {
            ...this.state.value,
            revision: response.revision,
            updatedAt: response.updatedAt,
          },
        });
      } catch (error) {
        // A rejected request was not committed; corrections must replace it.
        // Unknown transport failures retain the exact mutation for safe replay.
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        )
          this.uncertain = undefined;
        this.notify({
          status:
            error instanceof ApiError && error.status === 409
              ? 'conflict'
              : 'error',
          error: String(error),
        });
        return false;
      }
    }
    this.notify({ status: 'saved', error: '' });
    return true;
  }
}
