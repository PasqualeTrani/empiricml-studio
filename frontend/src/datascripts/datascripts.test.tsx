import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Collection } from './Collection';
import { Editor } from './Editor';
import { Autosave } from '../knowledge/autosave';
import { payload, type Datascript } from './types';

vi.mock('../etl/PythonCodeEditor', () => ({
  PythonCodeEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (code: string) => void;
  }) => (
    <textarea
      aria-label="Codice Python"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const initial: Datascript = {
  id: 'script',
  projectId: 'project',
  name: 'Source',
  description: 'Description',
  revision: 1,
  createdAt: '2026-11-14T12:30:00Z',
  updatedAt: '2026-11-14T12:30:00Z',
  lastStartedAt: null,
  outputDatasetId: null,
  connections: {},
  files: {},
  mode: 'code',
  source: {},
  lastTemplate: 'def main():\n    pass',
  code: 'def main():\n    pass',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows UTC metadata and never before the first launch, with independent delete action', () => {
  const open = vi.fn();
  const remove = vi.fn();
  render(<Collection items={[initial]} onOpen={open} onDelete={remove} />);
  expect(screen.getByText('2026-11-14 12:30 UTC')).toBeTruthy();
  expect(screen.getByText('Mai')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Elimina Datascript Source' }),
  );
  expect(remove).toHaveBeenCalledWith(initial);
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Source' }));
  expect(open).toHaveBeenCalledWith('script');
});

it('serializes edits during a save and retains the newer Python draft', async () => {
  let complete!: (value: Datascript) => void;
  const writer = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockImplementationOnce(async (value, revision) => ({
      ...value,
      revision: revision + 1,
    }));
  const store = new Autosave(initial, writer, payload);
  store.edit({ ...initial, code: 'first' });
  const pending = store.flush();
  store.edit({ ...initial, code: 'second' });
  complete({ ...initial, revision: 2 });
  expect(await pending).toBe(true);
  expect(writer.mock.calls[1][0].code).toBe('second');
  expect(writer.mock.calls[1][1]).toBe(2);
  expect(store.snapshot().value.revision).toBe(3);
});

it('waits for autosave and submits the accepted revision when Run is clicked', async () => {
  let stored = { ...initial };
  const calls: [string, RequestInit | undefined][] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      calls.push([url, options]);
      let value: unknown = stored;
      if (url.endsWith('/python-environment'))
        value = { activeVersion: 'v1', operation: { status: 'completed' } };
      else if (options?.method === 'PUT') {
        stored = {
          ...stored,
          ...JSON.parse(String(options.body)),
          revision: stored.revision + 1,
        };
        value = stored;
      } else if (url.endsWith('/runs'))
        value =
          options?.method === 'POST' ? { id: 'run', status: 'queued' } : [];
      return { ok: true, status: 200, json: async () => value };
    }),
  );
  render(
    <Editor
      initial={initial}
      connectors={[]}
      onClose={vi.fn()}
      onDataset={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Esegui' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.change(screen.getByLabelText('Codice Python'), {
    target: { value: 'new code' },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Esegui' }));
  });
  const submitted = calls.find(
    ([url, options]) => url.endsWith('/runs') && options?.method === 'POST',
  );
  expect(JSON.parse(String(submitted?.[1]?.body))).toEqual({ revision: 2 });
  expect(stored.code).toBe('new code');
});

it('starts with editable free code and creates without running', async () => {
  const { Create } = await import('./Create');
  const requests: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') requests.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => (url.endsWith('/files') ? [] : initial),
      };
    }),
  );
  const open = vi.fn();
  render(
    <Create
      projectId="project"
      connectors={[]}
      onOpen={open}
      onClose={vi.fn()}
    />,
  );
  expect((screen.getByLabelText('Modalità') as HTMLSelectElement).value).toBe(
    'code',
  );
  expect(
    (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
  ).toContain('    pass');
  fireEvent.change(screen.getByLabelText('Codice Python'), {
    target: { value: 'def main():\n    return custom()' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Crea Datascript' }));
  await waitFor(() => expect(open).toHaveBeenCalled());
  expect(requests).toEqual(['/api/v1/projects/project/datascripts']);
});

it('filters files and preserves configuration when customized template replacement is cancelled', async () => {
  const { AuthoringFields } = await import('./AuthoringFields');
  const { useState } = await import('react');
  const { defaults } = await import('./types');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () =>
        url.endsWith('/files')
          ? [
              { id: 'csv', name: 'DATA.CSV' },
              { id: 'excel', name: 'Book.XLSB' },
              { id: 'binary', name: 'no-extension' },
            ]
          : {
              code: `generated ${JSON.parse(String(options?.body)).source.separator || ','}`,
              files: { source: 'csv' },
              connections: {},
            },
    })),
  );
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const error = vi.fn();
  const busy = vi.fn();
  function Harness() {
    const [value, setValue] = useState(defaults);
    return (
      <AuthoringFields
        projectId="project"
        value={value}
        connectors={[]}
        onChange={setValue}
        onError={error}
        onPending={busy}
      />
    );
  }
  render(<Harness />);
  fireEvent.change(screen.getByLabelText('Modalità'), {
    target: { value: 'file' },
  });
  await screen.findByRole('option', { name: /DATA.CSV/ });
  expect(screen.queryByRole('option', { name: /no-extension/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('File del progetto'), {
    target: { value: 'csv' },
  });
  await waitFor(() =>
    expect(
      (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
    ).toBe('generated ,'),
  );
  fireEvent.change(screen.getByLabelText('Codice Python'), {
    target: { value: 'custom' },
  });
  fireEvent.change(screen.getByLabelText('Separatore'), {
    target: { value: ';' },
  });
  expect(confirm).toHaveBeenCalledOnce();
  expect((screen.getByLabelText('Separatore') as HTMLInputElement).value).toBe(
    ',',
  );
  expect(
    (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
  ).toBe('custom');
  confirm.mockReturnValue(true);
  fireEvent.change(screen.getByLabelText('Separatore'), {
    target: { value: ';' },
  });
  await waitFor(() =>
    expect(
      (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
    ).toBe('generated ;'),
  );
  confirm.mockRestore();
});

it('ignores obsolete templates and protects edits made during generation', async () => {
  const { AuthoringFields } = await import('./AuthoringFields');
  const { useState } = await import('react');
  const { defaults } = await import('./types');
  const pending: ((value: unknown) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/files'))
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'csv', name: 'data.csv' }],
        };
      return new Promise((resolve) => pending.push(resolve));
    }),
  );
  const error = vi.fn();
  const busy = vi.fn();
  function Harness() {
    const [value, setValue] = useState(defaults);
    return (
      <AuthoringFields
        projectId="project"
        value={value}
        connectors={[]}
        onChange={setValue}
        onError={error}
        onPending={busy}
      />
    );
  }
  render(<Harness />);
  fireEvent.change(screen.getByLabelText('Modalità'), {
    target: { value: 'file' },
  });
  await screen.findByRole('option', { name: /data.csv/ });
  fireEvent.change(screen.getByLabelText('File del progetto'), {
    target: { value: 'csv' },
  });
  fireEvent.change(screen.getByLabelText('Separatore'), {
    target: { value: ';' },
  });
  await act(async () =>
    pending[1]({ ok: true, status: 200, json: async () => ({ code: 'new' }) }),
  );
  await act(async () =>
    pending[0]({ ok: true, status: 200, json: async () => ({ code: 'old' }) }),
  );
  expect(
    (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
  ).toBe('new');
  fireEvent.change(screen.getByLabelText('Separatore'), {
    target: { value: '|' },
  });
  fireEvent.change(screen.getByLabelText('Codice Python'), {
    target: { value: 'typing' },
  });
  await act(async () =>
    pending[2]({
      ok: true,
      status: 200,
      json: async () => ({ code: 'replacement' }),
    }),
  );
  expect(
    (screen.getByLabelText('Codice Python') as HTMLTextAreaElement).value,
  ).toBe('typing');
});
