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
import { FeaturePicker } from './EditorControls';
import { emptyConfiguration } from './CreateExperimentModal';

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

it('adds exact manual feature names and rejects duplicates', () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <FeaturePicker
      label="Feature del modello"
      values={[]}
      available={['x']}
      onChange={onChange}
    />,
  );
  fireEvent.change(screen.getByLabelText('Feature del modello: nome'), {
    target: { value: ' generated feature ' },
  });
  fireEvent.click(screen.getByText('Aggiungi feature'));
  expect(onChange).toHaveBeenCalledWith([' generated feature ']);
  rerender(
    <FeaturePicker
      label="Feature del modello"
      values={[' generated feature ']}
      available={['x']}
      onChange={onChange}
    />,
  );
  fireEvent.change(screen.getByLabelText('Feature del modello: nome'), {
    target: { value: ' generated feature ' },
  });
  fireEvent.click(screen.getByText('Aggiungi feature'));
  expect(screen.getByRole('alert').textContent).toContain('già selezionata');
  fireEvent.click(
    screen.getByRole('button', { name: /Rimuovi.*generated feature/ }),
  );
  expect(onChange).toHaveBeenLastCalledWith([]);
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
