import { afterEach, expect, it, vi } from 'vitest';
import { NotebookBridge } from './notebookBridge';

const origin = 'http://localhost:3002';
function bridge() {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const callbacks = {
    ready: vi.fn(),
    environment: vi.fn(),
    error: vi.fn(),
    resource: vi.fn(),
  };
  const instance = new NotebookBridge(
    frame,
    { url: `${origin}/launch`, origin },
    callbacks,
  );
  const message = (
    data: object,
    source = frame.contentWindow,
    sender = origin,
  ) =>
    instance.message(
      new MessageEvent('message', { origin: sender, source, data }),
    );
  const post = vi.spyOn(frame.contentWindow!, 'postMessage');
  const save = () => {
    let pending: Promise<boolean> | undefined;
    instance.beforeNavigate(
      new CustomEvent('studio-before-navigate', {
        detail: {
          waitUntil: (promise: Promise<boolean>) => {
            pending = promise;
          },
        },
      }),
    );
    return pending!;
  };
  return { instance, callbacks, message, post, save };
}
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('ignores other origins, windows and malformed resource identifiers', () => {
  const { instance, callbacks, message } = bridge();
  message({ type: 'studio:environment' }, window);
  message(
    { type: 'studio:environment' },
    undefined,
    'https://untrusted.example',
  );
  message({ type: 'studio:resource', id: '../project' });
  expect(callbacks.environment).not.toHaveBeenCalled();
  expect(callbacks.resource).not.toHaveBeenCalled();
  message({ type: 'studio:environment' });
  expect(callbacks.environment).toHaveBeenCalledOnce();
  instance.dispose();
});

it('waits for correlated save acknowledgements and permits retry after failure', async () => {
  const { instance, callbacks, message, post, save } = bridge();
  message({ type: 'studio:ready' });
  const first = save();
  const id = post.mock.calls[0][0].id;
  message({ type: 'studio:saved', id: 'unrelated', success: true });
  message({ type: 'studio:saved', id, success: false });
  await expect(first).resolves.toBe(false);
  expect(callbacks.error).toHaveBeenCalledWith(
    expect.stringContaining('resta aperto'),
  );
  const second = save();
  message({
    type: 'studio:saved',
    id: post.mock.calls[1][0].id,
    success: true,
  });
  await expect(second).resolves.toBe(true);
  expect(callbacks.error).toHaveBeenLastCalledWith('');
  instance.dispose();
});

it('allows leaving before an editor has loaded and cancels pending saves on disposal', async () => {
  const { instance, message, save } = bridge();
  await expect(save()).resolves.toBe(true);
  message({ type: 'studio:ready' });
  const pending = save();
  instance.dispose();
  await expect(pending).resolves.toBe(false);
});
