import { fireEvent, render, screen } from '@testing-library/react';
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

it('selects only ready nonempty versions from this project and has no upload input', async () => {
  const dataset = {
    id: 'ready',
    name: 'source',
    projectId: 'project',
    latestVersion: true,
    rows: 2,
    columns: [{ name: 'x', type: 'Int64' }],
    preview: [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        path.endsWith('/catalogs')
          ? { metrics: [], validationMethods: [] }
          : [
              dataset,
              { ...dataset, id: 'foreign', projectId: 'other' },
              { ...dataset, id: 'empty', rows: 0 },
              { ...dataset, id: 'old', latestVersion: false },
            ],
    })),
  );
  const { container } = render(
    <CreateLaboratoryModal
      isOpen
      projectId="project"
      projectName="Research"
      onClose={vi.fn()}
      onCreateLab={vi.fn()}
    />,
  );
  await screen.findAllByRole('option', { name: /source · versione ready/ });
  const select = screen.getByLabelText('Dataset', {
    exact: true,
  }) as HTMLSelectElement;
  expect([...select.options].map((o) => o.value)).toEqual(['', 'ready']);
  expect(container.querySelector('input[type="file"]')).toBeNull();
  fireEvent.change(select, { target: { value: 'ready' } });
  expect(select.value).toBe('ready');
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
    fireEvent.click(screen.getByRole('button', { name: /Crea progetto/i }));
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ description: description.trim() }),
    );
  },
);
