import { expect, test } from '@playwright/test';
import { expectFieldFocus } from './fieldFocus';

const records: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of records.splice(0)) {
    expect((await request.delete(`/api/v1/records/${id}`)).status()).toBe(204);
  }
});

test('creates date-only temporal windows and reloads the unchanged API configuration', async ({
  page,
}) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  const project = await page.request
    .post('/api/v1/projects', { data: { name: 'Temporal windows' } })
    .then((r) => r.json());
  records.push(project.id);
  const csv =
    'date,x,y\n' +
    Array.from(
      { length: 90 },
      (_, i) =>
        `${new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)},${i},${2 * i + 1}`,
    ).join('\n');
  const dataset = await page.request
    .post('/api/v1/datasets', {
      multipart: {
        file: {
          name: 'temporal.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(csv),
        },
      },
    })
    .then((r) => r.json());
  records.push(dataset.id);
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Temporal windows' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .getByRole('button', { name: 'Nuovo Laboratorio', exact: true })
    .click();
  const picker = page.getByLabel('Dataset di test');
  await expect(picker).not.toBeVisible();
  await page
    .locator('summary')
    .filter({ hasText: 'Test set separato' })
    .click();
  await expect(picker).toBeVisible();
  await page
    .locator('summary')
    .filter({ hasText: 'Test set separato' })
    .click();
  await page.getByLabel('Nome laboratorio').fill('Temporal protocol');
  await page.getByLabel('Dataset', { exact: true }).selectOption(dataset.id);
  await page.getByLabel('Target', { exact: true }).selectOption('y');
  await page.getByLabel('Problema', { exact: true }).selectOption('regression');
  await page
    .getByRole('combobox', { name: 'Validazione', exact: true })
    .selectOption('TimeSeriesSplit');
  await page.getByLabel('Colonna data').fill('date');
  await page.getByLabel('RMSE', { exact: true }).check();
  const windows = [
    ['2026-01-01', '2026-02-01', '2026-02-01', '2026-03-01'],
    ['2026-01-15', '2026-03-01', '2026-03-01', '2026-04-01'],
  ];
  for (let index = 0; index < windows.length; index++) {
    if (index)
      await page.getByRole('button', { name: '+ Aggiungi finestra' }).click();
    const fields = page
      .getByRole('group', { name: `Finestra ${index + 1}`, exact: true })
      .locator('input');
    if (index) await expect(fields.first()).toBeFocused();
    for (let position = 0; position < 4; position++)
      await fields.nth(position).fill(windows[index][position]);
  }
  await page
    .getByRole('combobox', { name: 'Confronto', exact: true })
    .selectOption('statistical');
  await page.getByLabel('Alpha (%)').fill('2.75');
  await expectFieldFocus(page, page.getByLabel('Alpha (%)'));
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/laboratories') && r.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Crea Laboratorio', exact: true })
    .click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(201);
  const lab = await response.json();
  const persisted = await page.request
    .get(`/api/v1/laboratories/${lab.id}`)
    .then((r) => r.json());
  expect(persisted).toMatchObject({
    windows,
    dateColumn: 'date',
    validationMethod: 'TimeSeriesSplit',
    partitionCount: 2,
    alpha: 0.0275,
  });
  await page.reload();
  await page
    .locator('.project-card')
    .filter({ hasText: 'Temporal windows' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: 'Temporal protocol' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await expect(page.getByText('2 partizioni')).toBeVisible();
});
