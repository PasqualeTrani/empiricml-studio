import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CreateLaboratoryModal } from './CreateLaboratoryModal';

const response = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
const catalog = {
  metrics: [{ name: 'RMSE', problem: 'regression' }],
  validationMethods: [
    { name: 'KFold', parameters: ['cvFolds'], problems: ['regression'] },
    {
      name: 'TimeSeriesSplit',
      parameters: ['dateColumn', 'windows'],
      problems: ['regression'],
    },
  ],
};
const datasets = ['train', 'test'].map((id) => ({
  id,
  name: id,
  rows: 10,
  columns: [{ name: 'target' }],
  preview: [],
}));
const props = {
  isOpen: true,
  projectId: 'project',
  projectName: 'Research',
  onClose: vi.fn(),
  onCreateLab: vi.fn(),
};
afterEach(() => vi.unstubAllGlobals());

async function setup() {
  const fetch = vi.fn(async (path: string, options: RequestInit) =>
    response(
      options.method === 'POST'
        ? {}
        : path.endsWith('/catalogs')
          ? catalog
          : datasets,
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const view = render(<CreateLaboratoryModal {...props} />);
  await screen.findByRole('option', { name: 'train (10 righe)' });
  fireEvent.change(screen.getByLabelText('Nome laboratorio'), {
    target: { value: 'Temporal lab' },
  });
  fireEvent.change(screen.getByLabelText('Dataset', { exact: true }), {
    target: { value: 'train' },
  });
  fireEvent.change(screen.getByLabelText('Target'), {
    target: { value: 'target' },
  });
  fireEvent.change(screen.getByLabelText('Problema'), {
    target: { value: 'regression' },
  });
  fireEvent.click(screen.getByLabelText('RMSE'));
  return { ...view, fetch };
}
const changeMethod = (value: string) =>
  fireEvent.change(screen.getByLabelText('Validazione', { exact: true }), {
    target: { value },
  });
const dates = ['2026-01-01', '2026-02-01', '2026-02-01', '2026-03-01'];
function fillWindow(index: number, values = dates) {
  const group = screen.getByRole('group', { name: `Finestra ${index}` });
  const inputs = group.querySelectorAll('input');
  inputs.forEach((input, i) =>
    fireEvent.change(input, { target: { value: values[i] } }),
  );
  return inputs;
}

it('starts with one empty date window, preserves dates across methods, and submits ordered windows only for time validation', async () => {
  const { fetch, rerender } = await setup();
  changeMethod('TimeSeriesSplit');
  fireEvent.change(screen.getByLabelText('Colonna data'), {
    target: { value: 'date' },
  });
  expect(screen.getAllByText('Inizio incluso, fine esclusa')).toHaveLength(1);
  expect(
    screen.getAllByRole('button', { name: /Rimuovi finestra/ }),
  ).toHaveLength(1);
  expect(
    screen
      .getByRole('button', { name: 'Rimuovi finestra 1' })
      .hasAttribute('disabled'),
  ).toBe(true);
  const form = screen.getByLabelText('Nome laboratorio').closest('form')!;
  expect(form.checkValidity()).toBe(false);
  const inputs = fillWindow(1);
  expect(form.checkValidity()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '+ Aggiungi finestra' }));
  const second = screen.getByRole('group', { name: 'Finestra 2' });
  expect(second.querySelector('input')).toBe(document.activeElement);
  fillWindow(2, ['2026-01-15', '2026-02-15', '2026-02-15', '2026-03-15']);
  changeMethod('KFold');
  fireEvent.submit(form);
  await act(async () => {});
  const payload = () =>
    JSON.parse(
      fetch.mock.calls
        .filter(([, options]) => options.method === 'POST')
        .at(-1)![1].body as string,
    );
  expect(payload()).not.toHaveProperty('windows');
  changeMethod('TimeSeriesSplit');
  expect(
    screen.getByRole('group', { name: 'Finestra 1' }).querySelector('input')!
      .value,
  ).toBe(inputs[0].value);
  fireEvent.submit(form);
  await act(async () => {});
  expect(payload().windows).toEqual([
    dates,
    ['2026-01-15', '2026-02-15', '2026-02-15', '2026-03-15'],
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Rimuovi finestra 1' }));
  expect(
    screen.getByRole('group', { name: 'Finestra 1' }).querySelector('input')!
      .value,
  ).toBe('2026-01-15');
  rerender(<CreateLaboratoryModal {...props} isOpen={false} />);
  rerender(<CreateLaboratoryModal {...props} />);
  changeMethod('TimeSeriesSplit');
  expect(
    screen.getAllByRole('button', { name: /Rimuovi finestra/ }),
  ).toHaveLength(1);
  expect(
    screen.getByRole('group', { name: 'Finestra 1' }).querySelector('input')!
      .value,
  ).toBe('');
});

it('rejects incomplete, empty, reversed and overlapping train/validation ranges and clears errors after correction', async () => {
  await setup();
  changeMethod('TimeSeriesSplit');
  fireEvent.change(screen.getByLabelText('Colonna data'), {
    target: { value: 'date' },
  });
  const form = screen.getByLabelText('Nome laboratorio').closest('form')!;
  for (const values of [
    ['', ...dates.slice(1)],
    ['2026-02-01', ...dates.slice(1)],
    ['2026-03-01', ...dates.slice(1)],
    [dates[0], dates[1], '2026-01-31', dates[3]],
    [dates[0], dates[1], dates[2], dates[2]],
    [dates[0], dates[1], dates[2], '2026-01-01'],
  ]) {
    fillWindow(1, values);
    expect(form.checkValidity()).toBe(false);
  }
  fillWindow(1);
  expect(form.checkValidity()).toBe(true);
});

it('collapses the optional test picker without losing selection, separator or upload state', async () => {
  const { fetch } = await setup();
  const picker = screen.getByLabelText('Dataset di test');
  const details = picker.closest('details')!;
  expect(details).not.toBeNull();
  expect(details.open).toBe(false);
  fireEvent.click(details.querySelector('summary')!);
  fireEvent.change(picker, { target: { value: 'test' } });
  const separator = screen.getByLabelText(
    'Separatore CSV del test',
  ) as HTMLInputElement;
  fireEvent.change(separator, { target: { value: ';' } });
  fireEvent.click(details.querySelector('summary')!);
  expect(details.querySelector('summary')!.textContent).toContain(
    'Test set selezionato',
  );
  fireEvent.click(details.querySelector('summary')!);
  expect((picker as HTMLSelectElement).value).toBe('test');
  expect(separator.value).toBe(';');
  let complete: (value: unknown) => void = () => {};
  fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve as typeof complete;
      }),
  );
  fireEvent.change(
    within(details).getByLabelText('Carica test CSV o Parquet'),
    { target: { files: [new File(['x;target\n1;2'], 'test.csv')] } },
  );
  fireEvent.click(details.querySelector('summary')!);
  expect(details.querySelector('summary')!.textContent).toContain(
    'Caricamento test set',
  );
  expect(
    screen
      .getByRole('button', { name: 'Crea Laboratorio' })
      .hasAttribute('disabled'),
  ).toBe(true);
  fireEvent.submit(picker.closest('form')!);
  expect(
    fetch.mock.calls.filter(([path]) => path.includes('/laboratories')),
  ).toHaveLength(0);
  await act(async () => complete(response({ ...datasets[1], id: 'uploaded' })));
  expect((picker as HTMLSelectElement).value).toBe('uploaded');
  expect(
    screen
      .getByRole('button', { name: 'Crea Laboratorio' })
      .hasAttribute('disabled'),
  ).toBe(false);
});
