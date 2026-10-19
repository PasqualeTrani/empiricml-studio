import {
  addStep,
  addFeature,
  addModel,
  launch,
  addCanvasItem,
  closeCatalog,
} from './canvasActions';
import { expectFieldFocus } from './fieldFocus';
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
  // External font availability must not block application checks.
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Progetti di Machine Learning' }),
  ).toBeVisible();
  expect(
    await page.request.get('/api/v1/projects').then((r) => r.json()),
  ).toEqual([]);
  await expectFieldFocus(page, page.getByRole('searchbox'));
  await page
    .getByRole('button', { name: 'Nuovo Progetto', exact: true })
    .click();
  await expectFieldFocus(page, page.getByLabel('Nome del Progetto'));
  await expectFieldFocus(
    page,
    page.getByRole('textbox', { name: 'Descrizione', exact: true }),
  );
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
  await page.getByLabel('Fold', { exact: true }).fill('2');
  await page.getByLabel('RMSE', { exact: true }).check();
  await page
    .getByRole('button', { name: 'Crea Laboratorio', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: /Lancia Esperimento/ }),
  ).toBeDisabled();
  await addStep(page, 'PowerFeatures', 'x', '_squared');
  await addStep(page, 'StandardScaler', 'x_squared', '_scaled');
  await addFeature(page, 'x_squared_scaled');
  await addModel(page, 'XGBoost', '5');
  await page
    .getByRole('textbox', { name: 'Nome esperimento', exact: true })
    .fill('Generated feature model');
  await page.screenshot({
    path: testInfo.outputPath('experiment-editor.png'),
    fullPage: true,
  });
  await launch(page);
  const resultRow = page.getByRole('row', {
    name: 'Dettagli esperimento Generated feature model',
  });
  await expect(resultRow).toBeVisible({ timeout: 60000 });
  await resultRow.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('region', { name: 'Dettagli esperimento' }),
  ).toContainText('x_squared');
  await expect(
    page.getByRole('table', { name: 'Risultati dei fold' }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('experiment-details.png'),
    fullPage: true,
  });
  await page.keyboard.press('Escape');
  await expect(resultRow).toBeFocused();
  await expectFieldFocus(page, page.getByRole('searchbox'));
  await page
    .getByRole('checkbox', {
      name: 'Seleziona esperimento Generated feature model',
      exact: true,
    })
    .check();
  await page
    .getByRole('button', { name: 'Importanza delle feature', exact: true })
    .click();
  await expectFieldFocus(page, page.getByLabel('Permutazioni per feature'));
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await page.getByRole('searchbox').fill('unmatched');
  await expect(
    page.getByText('Nessun esperimento corrisponde alla ricerca.'),
  ).toBeVisible();
  await page.getByRole('searchbox').fill('');
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await addFeature(page, 'x');
  await addModel(page, 'XGBoost', '10');
  await page
    .getByRole('textbox', { name: 'Nome esperimento', exact: true })
    .fill('Candidate model');
  await launch(page);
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
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await addModel(page, 'LinearRegression');
  await addStep(page, 'SimpleImputer', 'x');
  await addStep(page, 'StandardScaler', 'x');
  await addFeature(page, 'x');
  await page
    .getByRole('textbox', { name: 'Nome esperimento', exact: true })
    .fill('Manual linear model');
  await launch(page);
  await expect(
    page.getByRole('row', {
      name: 'Dettagli esperimento Manual linear model',
    }),
  ).toBeVisible({ timeout: 60000 });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.classList.toggle('dark', value === 'dark');
    }, theme);
    for (const width of [1672, 1280, 390]) {
      await page.setViewportSize({ width, height: 941 });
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
      await expect(
        page.getByText('Anteprima pronta', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      await addCanvasItem(page, 'Features', 'x');
      const modal = page.getByRole('region', { name: 'Editor esperimento' });
      await expect(
        modal.getByRole('button', { name: 'Torna al laboratorio' }),
      ).toBeInViewport();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const panel = await page.locator('.experiment-modal').boundingBox();
      const navbar = await page.getByRole('banner').boundingBox();
      const margin = width < 768 ? 8 : 14;
      expect(panel).toMatchObject({
        x: margin,
        y: navbar!.y + navbar!.height + (width < 768 ? 8 : 12),
        width: width - margin * 2,
        height: 941 - 60 - margin - (width < 768 ? 8 : 12),
      });
      await expect(modal.getByRole('navigation')).toHaveCount(0);
      await expect(modal.getByText('EmpiricML')).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath(`editor-${theme}-${width}.png`),
        fullPage: true,
      });
      await closeCatalog(page);
      await page.getByText('Vista', { exact: true }).click();
      for (let step = 0; step < 4; step++)
        await page.getByRole('button', { name: 'Aumenta zoom' }).click();
      const catalog = page.getByRole('complementary');
      expect((await catalog.boundingBox())!.width).toBe(56);
      await expect(
        catalog.getByRole('button', { name: 'Mostra catalogo' }),
      ).toBeInViewport();
      await catalog.getByRole('button', { name: 'Mostra catalogo' }).click();
      await expect(
        catalog.getByRole('button', { name: 'Nascondi catalogo' }),
      ).toBeInViewport();
      await expect(
        page.getByRole('button', { name: 'Torna al laboratorio' }),
      ).toBeInViewport();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await closeCatalog(page);
      await page.getByRole('button', { name: 'Torna al laboratorio' }).click();
    }
  }
  await page.reload();
  await page
    .locator('.project-card')
    .filter({ hasText: 'End to end research' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: 'Real regression' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await expect(
    page.getByRole('cell', { name: 'Generated feature model', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Manual linear model', exact: true }),
  ).toBeVisible();
});
