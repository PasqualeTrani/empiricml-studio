import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LaboratoryDetailView } from './LaboratoryDetailView';
import { ProjectDetailView } from './ProjectDetailView';
import { Laboratory, Project } from '../types/empiric';

const lab = {
  id: 'lab',
  projectId: 'project',
  name: 'Validation',
  datasetId: 'train',
  experiments: [],
  metrics: ['RMSE'],
  results: { columns: [], rows: [] },
} as unknown as Laboratory;
const project = {
  id: 'project',
  name: 'Research',
  description: '',
  laboratories: [lab],
} as unknown as Project;
const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
afterEach(() => vi.unstubAllGlobals());

function renderDetail() {
  const refresh = vi.fn();
  render(
    <LaboratoryDetailView
      project={project}
      laboratory={lab}
      onBack={vi.fn()}
      onRefresh={refresh}
      onOpenNewExperiment={vi.fn()}
      onInspectExperiment={vi.fn()}
    />,
  );
  return { refresh };
}

it('opens laboratory from clickable card in Machine Learning section and isolates delete button', () => {
  const select = vi.fn();
  const remove = vi.fn();
  const view = render(
    <ProjectDetailView
      project={project}
      initialSection="ml"
      onBack={vi.fn()}
      onSelectLab={select}
      onOpenNewLab={vi.fn()}
      onDeleteLab={remove}
    />,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Elimina laboratorio Validation' }),
  );
  expect(remove).toHaveBeenCalledWith('lab');
  expect(select).not.toHaveBeenCalled();

  fireEvent.click(view.container.querySelector('.laboratory-card')!);
  expect(select).toHaveBeenCalledWith('lab');
});

it('traps focus, handles Escape and refreshes immutable test set association in LaboratoryDetailView', async () => {
  const fetch = vi.fn(async (path: string, options?: RequestInit) =>
    response(
      options?.method === 'PUT'
        ? { ...lab, testDatasetId: 'test', testDatasetName: 'External' }
        : String(path).includes('/catalog')
          ? { metrics: [], validationMethods: [] }
          : [
              {
                id: 'train',
                name: 'Training',
                projectId: 'project',
                rows: 10,
                latestVersion: true,
              },
              {
                id: 'test',
                name: 'External',
                projectId: 'project',
                rows: 10,
                latestVersion: true,
              },
            ],
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const { refresh } = renderDetail();
  const opener = screen.getByRole('button', { name: 'Aggiungi test set' });
  opener.focus();
  fireEvent.click(opener);
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Annulla' }),
    ),
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
  fireEvent.click(opener);
  await screen.findByRole('option', { name: 'External · versione test' });
  expect(
    screen.queryByRole('option', { name: 'Training · versione train' }),
  ).toBeNull();
  const submit = screen.getByRole('button', { name: 'Associa test set' });
  expect(submit.hasAttribute('disabled')).toBe(true);
  fireEvent.change(screen.getByLabelText('Dataset di test'), {
    target: { value: 'test' },
  });
  fireEvent.click(submit);
  await screen.findByText('Test set: External');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Aggiungi test set' }),
  ).toBeNull();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Nuovo Esperimento' }),
    ),
  );
  expect(refresh).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/laboratories/lab/test-dataset',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ datasetId: 'test' }),
    }),
  );
});

it('keeps errors actionable and blocks dismissal while association is pending', async () => {
  let fail!: (error: Error) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, options?: RequestInit) =>
      options?.method === 'PUT'
        ? new Promise((_resolve, reject) => {
            fail = reject;
          })
        : Promise.resolve(
            response(
              String(path).includes('/catalog')
                ? { metrics: [], validationMethods: [] }
                : [
                    {
                      id: 'test',
                      name: 'External',
                      projectId: 'project',
                      rows: 10,
                      latestVersion: true,
                    },
                  ],
            ),
          ),
    ),
  );
  renderDetail();
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi test set' }));
  await screen.findByRole('option', { name: 'External · versione test' });
  fireEvent.change(screen.getByLabelText('Dataset di test'), {
    target: { value: 'test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Associa test set' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Annulla' }).hasAttribute('disabled'),
  ).toBe(true);
  fail(new Error('Incompatible dataset'));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Incompatible dataset',
  );
  expect(screen.getByLabelText('Dataset di test')).toHaveProperty(
    'value',
    'test',
  );
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});
