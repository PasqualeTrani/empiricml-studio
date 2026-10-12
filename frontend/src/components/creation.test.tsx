import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CreateLaboratoryModal } from './CreateLaboratoryModal';
import { CreateProjectModal } from './CreateProjectModal';
import { emptyConfiguration } from '../hooks/usePipelineEditor';

it('validates the project name and submits trimmed input', () => {
  const onCreate = vi.fn();
  render(
    <CreateProjectModal isOpen onClose={vi.fn()} onCreateProject={onCreate} />,
  );
  const name = screen.getByLabelText(/Nome del Progetto/);
  fireEvent.change(name, { target: { value: 'ab' } });
  fireEvent.submit(name.closest('form')!);
  expect(screen.getByRole('alert').textContent).toContain('almeno 3');
  fireEvent.change(name, { target: { value: '  Research  ' } });
  fireEvent.submit(name.closest('form')!);
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Research', laboratories: [] }),
  );
});

it('new configurations have no steps, features or overridden native defaults', () => {
  expect(emptyConfiguration()).toMatchObject({
    steps: [],
    features: [],
    hyperparameters: {},
  });
});

it('retains a dataset uploaded before the initial catalog finishes loading', async () => {
  let completeCatalog: (value: unknown) => void = () => undefined;
  const pendingCatalog = new Promise((resolve) => {
    completeCatalog = resolve;
  });
  const dataset = {
    id: 'uploaded',
    name: 'user.csv',
    rows: 2,
    columns: [{ name: 'x', type: 'Int64' }],
    preview: [],
  };
  const response = (data: unknown) => ({
    ok: true,
    status: 200,
    json: async () => data,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((path: string, options: RequestInit) => {
      if (path.endsWith('/catalogs')) return pendingCatalog;
      return Promise.resolve(
        response(options.method === 'POST' ? dataset : []),
      );
    }),
  );
  render(
    <CreateLaboratoryModal
      isOpen
      projectId="project"
      projectName="Research"
      onClose={vi.fn()}
      onCreateLab={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText('Carica CSV o Parquet'), {
    target: { files: [new File(['x\n1\n2'], 'user.csv')] },
  });
  await waitFor(() =>
    expect((screen.getByLabelText('Dataset') as HTMLSelectElement).value).toBe(
      'uploaded',
    ),
  );
  await act(async () => {
    completeCatalog(response({ transformers: [], models: {}, metrics: [] }));
  });
  expect((screen.getByLabelText('Dataset') as HTMLSelectElement).value).toBe(
    'uploaded',
  );
  expect(
    screen.getByRole('option', { name: 'user.csv (2 righe)' }),
  ).toBeTruthy();
  vi.unstubAllGlobals();
});

it('does not reset project inputs when workspace polling changes the close callback', () => {
  const { rerender } = render(
    <CreateProjectModal isOpen onClose={vi.fn()} onCreateProject={vi.fn()} />,
  );
  fireEvent.change(screen.getByLabelText(/Nome del Progetto/), {
    target: { value: 'In progress' },
  });
  rerender(
    <CreateProjectModal isOpen onClose={vi.fn()} onCreateProject={vi.fn()} />,
  );
  expect(
    (screen.getByLabelText(/Nome del Progetto/) as HTMLInputElement).value,
  ).toBe('In progress');
});

it.each(['csv', 'parquet'])(
  'announces pending %s upload and restores controls after failure and retry',
  async (extension) => {
    let complete: (value: unknown) => void = () => undefined;
    const response = (body: unknown, ok = true) => ({
      ok,
      status: ok ? 200 : 422,
      json: async () => body,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((path: string, options: RequestInit) => {
        if (options.method === 'POST')
          return new Promise((resolve) => {
            complete = resolve;
          });
        return Promise.resolve(
          response(
            path.endsWith('/catalogs')
              ? { metrics: [], validationMethods: [] }
              : [],
          ),
        );
      }),
    );
    render(
      <CreateLaboratoryModal
        isOpen
        projectId="project"
        projectName="Research"
        onClose={vi.fn()}
        onCreateLab={vi.fn()}
      />,
    );
    const input = screen.getByLabelText(
      'Carica CSV o Parquet',
    ) as HTMLInputElement;
    const upload = () =>
      fireEvent.change(input, {
        target: { files: [new File(['x'], `dataset.${extension}`)] },
      });
    upload();
    expect(screen.getByRole('status').textContent).toContain(
      'Caricamento dataset',
    );
    expect(input.disabled).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Crea Laboratorio',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    upload();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(1);
    await act(async () =>
      complete(response({ detail: 'Import failed' }, false)),
    );
    expect(screen.getByRole('alert').textContent).toContain('Import failed');
    expect(input.disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    upload();
    await act(async () =>
      complete(
        response({
          id: 'retry',
          name: `dataset.${extension}`,
          rows: 2,
          columns: [],
          preview: [],
        }),
      ),
    );
    expect(input.disabled).toBe(false);
    expect((screen.getByLabelText('Dataset') as HTMLSelectElement).value).toBe(
      'retry',
    );
    expect(screen.queryByRole('status')).toBeNull();
    vi.unstubAllGlobals();
  },
);

it.each(['', '   ', '  Research description  '])(
  'submits an optional trimmed project description: %j',
  (description) => {
    const onCreate = vi.fn();
    render(
      <CreateProjectModal
        isOpen
        onClose={vi.fn()}
        onCreateProject={onCreate}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Nome del Progetto/), {
      target: { value: 'Research' },
    });
    fireEvent.change(screen.getByLabelText('Descrizione'), {
      target: { value: description },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crea Progetto' }));
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ description: description.trim() }),
    );
  },
);
