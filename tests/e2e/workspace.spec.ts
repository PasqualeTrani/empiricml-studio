import { expect, test } from '@playwright/test';

const createdProjects: string[] = [];
const createdDatasets: string[] = [];
test.afterEach(async ({ request }) => {
  if (!process.env.E2E_CLEANUP) return;
  for (const id of [...createdProjects, ...createdDatasets]) {
    const response = await request.delete(`/api/v1/records/${id}`);
    expect(response.status()).toBe(204);
  }
});

test('empty workspace through upload, generated feature, real training and reload', async ({
  page,
}) => {
  page.on('response', async (response) => {
    if (response.request().method() !== 'POST' || response.status() !== 201)
      return;
    if (response.url().endsWith('/projects'))
      createdProjects.push((await response.json()).id);
    if (response.url().endsWith('/datasets'))
      createdDatasets.push((await response.json()).id);
  });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Progetti di Machine Learning' }),
  ).toBeVisible();
  expect(
    await page.request.get('/api/v1/projects').then((r) => r.json()),
  ).toEqual([]);
  await page
    .getByRole('button', { name: 'Nuovo Progetto', exact: true })
    .click();
  await page.getByLabel('Nome del Progetto').fill('End to end research');
  await page.getByRole('button', { name: /Crea Progetto/ }).click();
  await page
    .getByRole('button', { name: 'Nuovo Laboratorio', exact: true })
    .click();
  await page.getByLabel('Laboratory name').fill('Real regression');
  const csv =
    'x,y\n' +
    Array.from({ length: 80 }, (_, i) => `${i},${i * 2 + 1}`).join('\n');
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith('/datasets') &&
      response.request().method() === 'POST',
  );
  await page.getByLabel('Upload CSV or Parquet').setInputFiles({
    name: 'sample.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });
  const uploadResponse = await uploaded;
  expect(uploadResponse.status(), await uploadResponse.text()).toBe(201);
  await expect(page.getByLabel('Dataset', { exact: true })).not.toHaveValue('');
  await page.getByLabel('Target', { exact: true }).selectOption('y');
  await page.getByLabel('Problem', { exact: true }).selectOption('regression');
  await page.getByLabel('Folds', { exact: true }).fill('2');
  await page.getByLabel('RMSE', { exact: true }).check();
  await page
    .getByRole('button', { name: 'Create laboratory', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'New experiment', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Start experiment' }),
  ).toBeDisabled();
  await page
    .getByLabel('Add transformer', { exact: true })
    .selectOption('PowerFeatures');
  await page.getByLabel('Step features name').fill('x');
  await page
    .getByRole('group', { name: 'Step features', exact: true })
    .getByRole('button', { name: 'Add feature' })
    .click();
  await page.getByLabel('suffix', { exact: true }).fill('_squared');
  await expect(page.getByText('Preview ready', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await page.getByLabel('Model features name').fill('x_squared');
  await page
    .getByRole('group', { name: 'Model features', exact: true })
    .getByRole('button', { name: 'Add feature' })
    .click();
  await page.getByLabel('n_estimators', { exact: true }).fill('5');
  await page
    .getByLabel('Experiment name', { exact: true })
    .fill('Generated feature model');
  await page.getByRole('button', { name: 'Start experiment' }).click();
  await expect(
    page.getByRole('cell', { name: 'completed', exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('x_squared');
  await expect(page.getByRole('dialog')).toContainText('trainingSeconds');
  await page.reload();
  await page.getByText('End to end research', { exact: true }).click();
  await page.getByText('Real regression', { exact: true }).click();
  await expect(
    page.getByRole('cell', { name: 'Generated feature model' }),
  ).toBeVisible();
});
