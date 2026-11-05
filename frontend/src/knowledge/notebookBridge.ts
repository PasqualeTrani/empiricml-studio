import type { NavigationDetail } from './navigation';

type Launch = { url: string; origin: string };
type Callbacks = {
  ready: () => void;
  environment: () => void;
  error: (message: string) => void;
  resource: (id: string) => void;
};

export class NotebookBridge {
  private pending = new Map<string, (success: boolean) => void>();
  private ready = false;
  constructor(
    private frame: HTMLIFrameElement,
    private launch: Launch,
    private callbacks: Callbacks,
  ) {}

  message = (event: MessageEvent) => {
    if (
      event.origin !== this.launch.origin ||
      event.source !== this.frame.contentWindow
    )
      return;
    switch (event.data?.type) {
      case 'studio:ready':
        this.ready = true;
        this.callbacks.ready();
        break;
      case 'studio:environment':
        this.callbacks.environment();
        break;
      case 'studio:resource':
        if (
          typeof event.data.id === 'string' &&
          /^[a-f0-9]{32}$/.test(event.data.id)
        )
          this.callbacks.resource(event.data.id);
        break;
      case 'studio:saved':
        this.saved(event.data);
        break;
    }
  };

  private saved(data: { id: string; success: boolean }) {
    const resolve = this.pending.get(data.id);
    if (!resolve) return;
    this.pending.delete(data.id);
    if (!data.success)
      this.callbacks.error(
        'Salvataggio non riuscito. Il notebook resta aperto: risolvi il conflitto o riprova.',
      );
    if (data.success === true) this.callbacks.error('');
    resolve(data.success === true);
  }

  private save() {
    if (!this.ready) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.callbacks.error(
          'Jupyter non ha confermato il salvataggio. Riprova.',
        );
        resolve(false);
      }, 30000);
      this.pending.set(id, (success) => {
        clearTimeout(timer);
        resolve(success);
      });
      this.frame.contentWindow?.postMessage(
        { type: 'studio:save', id },
        this.launch.origin,
      );
    });
  }

  beforeNavigate = (event: Event) => {
    (event as CustomEvent<NavigationDetail>).detail.waitUntil(this.save());
  };

  dispose() {
    for (const resolve of this.pending.values()) resolve(false);
    this.pending.clear();
  }
}
