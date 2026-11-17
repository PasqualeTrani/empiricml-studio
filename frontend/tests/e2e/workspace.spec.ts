import { projectDataset } from './datasetFixture';
import {
  addStep,
  addFeature,
  addModel,
  launch,
  addCanvasItem,
  closeCatalog,
  waitForPreview,
} from './canvasActions';
import { expectFieldFocus } from './fieldFocus';
import { expect, test } from './test';

const createdProjects: string[] = [];
test.afterEach(async ({ request }) => {
  if (!process.env.E2E_CLEANUP) return;
  for (const id of createdProjects) {
    const response = await request.delete(`/api/v1/records/${id}`);
    expect(response.status()).toBe(204);
  }
});

test('empty workspace through a project dataset, generated feature, real training and reload', async ({
  page,
}, testInfo) => {
  page.on('response', async (response) => {
    if (response.request().method() !== 'POST' || response.status() !== 201)
      return;
    if (response.url().endsWith('/projects'))
      createdProjects.push((await response.json()).id);
  });
  page.on('pageerror', (error) => console.error(error.message));
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'I tuoi progetti' }),
  ).toBeVisible();
  expect(
    await page.request.get('/api/v1/projects').then((r) => r.json()),
  ).toEqual([]);
  await page
    .getByRole('button', { name: 'Nuovo progetto', exact: true })
    .click();
  await expectFieldFocus(page, page.getByLabel('Nome del Progetto'));
  await expectFieldFocus(
    page,
    page.getByRole('textbox', { name: 'Descrizione', exact: true }),
  );
  await page.getByLabel('Nome del Progetto').fill('End to end research');
  await page.getByRole('button', { name: /Crea progetto/i }).click();
  await expect.poll(() => createdProjects.length).toBe(1);
  const csv =
    'x,y\n' +
    Array.from({ length: 80 }, (_, i) => `${i},${i * 2 + 1}`).join('\n');
  const dataset = await projectDataset(
    page,
    createdProjects[0],
    'sample.csv',
    csv,
  );
  await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
  await page
    .getByRole('button', { name: 'Nuovo laboratorio', exact: true })
    .click();
  await page.getByLabel('Nome laboratorio').fill('Real regression');
  await page
    .getByRole('combobox', { name: 'Dataset', exact: true })
    .selectOption(dataset.id);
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
    .getByRole('button', { name: 'Importanza Features', exact: true })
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
  for (const width of [1672, 1280, 1000]) {
    await page.setViewportSize({ width, height: 941 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`laboratory-dark-${width}.png`),
      fullPage: true,
    });
    await page
      .getByRole('row', { name: 'Dettagli esperimento Candidate model' })
      .click();
    await page.screenshot({
      path: testInfo.outputPath(`details-dark-${width}.png`),
      fullPage: true,
    });
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .click();
    await waitForPreview(page);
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
    const panel = (await page.locator('.experiment-modal').boundingBox())!;
    const windowBounds = (await page
      .locator('.resource-window')
      .boundingBox())!;
    await expect(page.getByRole('banner')).toHaveCount(0);
    expect(windowBounds.x).toBeGreaterThan(0);
    expect(windowBounds.y).toBeGreaterThan(0);
    expect(windowBounds.x + windowBounds.width).toBeLessThan(width);
    expect(windowBounds.y + windowBounds.height).toBeLessThan(941);
    expect(panel.x).toBeGreaterThan(windowBounds.x);
    expect(panel.y).toBeGreaterThan(windowBounds.y);
    expect(panel.x + panel.width).toBeLessThan(
      windowBounds.x + windowBounds.width,
    );
    expect(panel.y + panel.height).toBeLessThan(
      windowBounds.y + windowBounds.height,
    );
    await expect(
      page.getByRole('button', { name: 'Chiudi finestra' }),
    ).toBeInViewport();
    await expect(modal.getByRole('navigation')).toHaveCount(0);
    await expect(modal.getByText('EmpiricML')).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`editor-dark-${width}.png`),
      fullPage: true,
    });
    await closeCatalog(page);
    await expect(page.getByRole('button', { name: 'Zoom In' })).toHaveCount(1);
    const catalog = page.getByRole('complementary');
    const catalogWidth = (await catalog.boundingBox())!.width;
    expect(catalogWidth).toBeGreaterThan(panel.width - 60);
    expect(catalogWidth).toBeLessThanOrEqual(panel.width);
    await expect(
      catalog.getByRole('button', { name: 'Tutte le categorie' }),
    ).toBeDisabled();
    await catalog
      .getByRole('button', { name: 'Algoritmi', exact: true })
      .click();
    await expect(catalog.getByRole('searchbox')).toHaveCount(0);
    await expect(catalog.locator('.catalog-card').first()).toBeInViewport();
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
  await page.reload();
  await expectFieldFocus(page, page.getByRole('searchbox'));
  await page
    .locator('.project-card')
    .filter({ hasText: 'End to end research' })
    .click();
  await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
  await page
    .locator('table[aria-label=Laboratori] tbody tr')
    .filter({ hasText: 'Real regression' })
    .click();
  await expect(
    page.getByRole('cell', { name: 'Generated feature model', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Manual linear model', exact: true }),
  ).toBeVisible();
});
