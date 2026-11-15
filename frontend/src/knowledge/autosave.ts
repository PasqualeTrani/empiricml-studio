import { ApiError, api } from '../api';
import { collectionOf, payload, type Resource } from './types';

export type Revisioned = { revision: number; updatedAt: string };
export type SaveState<T = Resource> = {
  value: T;
  status: 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';
  error: string;
};
export type Writer<T = Resource> = (value: T, revision: number) => Promise<T>;
const write: Writer = (value, revision) =>
  api(`/${collectionOf(value)}/${value.id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...payload(value), revision }),
  });

export class Autosave<T extends Revisioned = Resource> {
  state: SaveState<T>;
  private saved: string | null;
  private revision: number;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<boolean>;
  private listeners = new Set<() => void>();

  constructor(
    initial: T,
    private writer: Writer<T> = write as unknown as Writer<T>,
    private serialize: (value: T) => unknown = payload as unknown as (
      value: T,
    ) => unknown,
  ) {
    this.state = { value: initial, status: 'saved', error: '' };
    this.saved = JSON.stringify(this.serialize(initial));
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
    return this.saved !== JSON.stringify(this.serialize(this.state.value));
  }
  get needsProtection() {
    return this.dirty || this.state.status !== 'saved';
  }
  private publish(update: Partial<SaveState<T>>) {
    this.state = { ...this.state, ...update };
    this.listeners.forEach((listener) => listener());
  }
  edit(value: T) {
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
  private dirtyStatus(value: T) {
    return this.saved === JSON.stringify(this.serialize(value))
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
      const signature = JSON.stringify(this.serialize(value));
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
