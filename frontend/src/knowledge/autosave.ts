import { ApiError, api } from '../api';
import { collectionOf, payload, type Resource } from './types';

export type SaveState = {
  value: Resource;
  status: 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';
  error: string;
};
type Writer = (value: Resource, revision: number) => Promise<Resource>;
const write: Writer = (value, revision) =>
  api(`/${collectionOf(value)}/${value.id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload(value), revision }),
  });

export class Autosave {
  state: SaveState;
  private saved: string | null;
  private revision: number;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<boolean>;
  private listeners = new Set<() => void>();

  constructor(
    initial: Resource,
    private writer: Writer = write,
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
  get dirty() {
    return this.saved !== JSON.stringify(payload(this.state.value));
  }
  get needsProtection() {
    return this.dirty || this.state.status !== 'saved';
  }
  private publish(update: Partial<SaveState>) {
    this.state = { ...this.state, ...update };
    this.listeners.forEach((listener) => listener());
  }
  edit(value: Resource) {
    const blocked =
      this.state.status === 'conflict' || this.state.status === 'error';
    this.publish({
      value,
      status: blocked
        ? this.state.status
        : this.pending
          ? 'saving'
          : this.dirtyStatus(value),
    });
    clearTimeout(this.timer);
    if (!blocked)
      this.timer = setTimeout(() => {
        void this.flush();
      }, 600);
  }
  private dirtyStatus(value: Resource) {
    return this.saved === JSON.stringify(payload(value))
      ? ('saved' as const)
      : ('dirty' as const);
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
    while (this.dirty) {
      const value = this.state.value;
      const signature = JSON.stringify(payload(value));
      this.publish({ status: 'saving', error: '' });
      try {
        const response = await this.writer(value, this.revision);
        this.revision = response.revision;
        this.saved = signature;
        // Only server metadata may replace local state; edits made in flight survive.
        this.publish({
          value: {
            ...this.state.value,
            revision: response.revision,
            updatedAt: response.updatedAt,
          },
        });
      } catch (error) {
        // A lost response may follow a committed write. Revalidate even if the
        // user reverted to the original body while that request was pending.
        this.saved = null;
        this.publish({
          status:
            error instanceof ApiError && error.status === 409
              ? 'conflict'
              : 'error',
          error: String(error),
        });
        return false;
      }
    }
    this.publish({ status: 'saved', error: '' });
    return true;
  }
}
