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
}, testInfo) => {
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
  await page.getByLabel('Nome laboratorio').fill('Real regression');
  const csv =
    'x,y\n' +
    Array.from({ length: 80 }, (_, i) => `${i},${i * 2 + 1}`).join('\n');
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith('/datasets') &&
      response.request().method() === 'POST',
  );
  await page.getByLabel('Carica CSV o Parquet').setInputFiles({
    name: 'sample.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });
  const uploadResponse = await uploaded;
  expect(uploadResponse.status(), await uploadResponse.text()).toBe(201);
  await expect(page.getByLabel('Dataset', { exact: true })).not.toHaveValue('');
  await page.getByLabel('Target', { exact: true }).selectOption('y');
  await page.getByLabel('Problema', { exact: true }).selectOption('regression');
  await page.getByLabel('Folds', { exact: true }).fill('2');
  await page.getByLabel('RMSE', { exact: true }).check();
  await page
    .getByRole('button', { name: 'Crea Laboratorio', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Avvia esperimento' }),
  ).toBeDisabled();
  await page
    .getByLabel('Aggiungi trasformatore', { exact: true })
    .selectOption('PowerFeatures');
  await page.getByLabel('Feature del passaggio: nome').fill('x');
  await page
    .getByRole('group', { name: 'Feature del passaggio', exact: true })
    .getByRole('button', { name: 'Aggiungi feature' })
    .click();
  await page.getByLabel('suffix', { exact: true }).fill('_squared');
  await expect(page.getByText('Anteprima pronta', { exact: true })).toBeVisible(
    {
      timeout: 30000,
    },
  );
  await page.getByLabel('Feature del modello: nome').fill('x_squared');
  await page
    .getByRole('group', { name: 'Feature del modello', exact: true })
    .getByRole('button', { name: 'Aggiungi feature' })
    .click();
  await page.getByLabel('n_estimators', { exact: true }).fill('5');
  await page
    .getByRole('textbox', { name: 'Nome esperimento', exact: true })
    .fill('Generated feature model');
  await page.getByRole('button', { name: 'Salva bozza' }).click();
  await expect(page.getByText('Bozza salvata.')).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('experiment-editor.png'),
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Avvia esperimento' }).click();
  const resultRow = page.getByRole('row', {
    name: 'Dettagli esperimento Generated feature model',
  });
  await expect(resultRow).toBeVisible({ timeout: 60000 });
  await resultRow.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('x_squared');
  await expect(
    page.getByRole('table', { name: 'Risultati dei fold' }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('experiment-details.png'),
    fullPage: true,
  });
  await page.keyboard.press('Escape');
  await expect(resultRow).toBeFocused();
  await page.getByRole('searchbox').fill('unmatched');
  await expect(
    page.getByText('Nessun esperimento corrisponde alla ricerca.'),
  ).toBeVisible();
  await page.getByRole('searchbox').fill('');
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await page
    .getByLabel('Bozze salvate')
    .selectOption({ label: 'Generated feature model' });
  await page
    .getByRole('textbox', { name: 'Nome esperimento', exact: true })
    .fill('Candidate model');
  await page.getByLabel('n_estimators', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Avvia esperimento' }).click();
  await expect(
    page.getByRole('row', { name: 'Dettagli esperimento Candidate model' }),
  ).toBeVisible({ timeout: 60000 });
  await page
    .getByRole('combobox', { name: 'Riferimento', exact: true })
    .selectOption({ label: 'Generated feature model' });
  await page
    .getByRole('combobox', { name: 'Candidato', exact: true })
    .selectOption({ label: 'Candidate model' });
  await page.getByRole('button', { name: 'Confronta', exact: true }).click();
  await expect(
    page.getByRole('table', { name: 'Confronto delle metriche' }),
  ).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.classList.toggle('dark', value === 'dark');
    }, theme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`laboratory-${theme}-${width}.png`),
        fullPage: true,
      });
      await page
        .getByRole('row', { name: 'Dettagli esperimento Candidate model' })
        .click();
      await page.screenshot({
        path: testInfo.outputPath(`details-${theme}-${width}.png`),
        fullPage: true,
      });
      await page.keyboard.press('Escape');
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page.screenshot({
        path: testInfo.outputPath(`editor-${theme}-${width}.png`),
        fullPage: true,
      });
      await page.keyboard.press('Escape');
    }
  }
  await page.reload();
  await page.getByText('End to end research', { exact: true }).click();
  await page.getByText('Real regression', { exact: true }).click();
  await expect(
    page.getByRole('cell', { name: 'Generated feature model' }),
  ).toBeVisible();
});
