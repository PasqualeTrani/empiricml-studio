import { expect, test, Page, Locator } from '@playwright/test';
import { referenceFixture } from './referenceFixture';
import {
  addCanvasItem,
  addFeature,
  addModel,
  confirmCanvas,
  closeCatalog,
} from './canvasActions';

async function sheet(
  page: Page,
  names = ['a', 'b', 'c', 'd', 'e', 'category', 'prob_1'],
) {
  const catalog = await page.request
    .get('/api/v1/catalogs?problem=regression')
    .then((r) => r.json());
  await referenceFixture(page);
  const columns = names.map((name) => ({
    name,
    type: name === 'category' ? 'String' : 'Float64',
  }));
  let steps: {
    id: string;
    transformer: string;
    parameters: Record<string, unknown>;
  }[] = [];
  await page.route('**/catalogs?*', (route) =>
    route.fulfill({ json: catalog }),
  );
  await page.route('**/datasets/dataset', (route) =>
    route.fulfill({ json: { id: 'dataset', columns } }),
  );
  await page.route('**/previews', async (route) => {
    steps = route.request().postDataJSON().steps;
    await route.fulfill({ json: { id: 'preview' } });
  });
  await page.route('**/jobs/preview', (route) =>
    route.fulfill({
      json: {
        status: 'completed',
        result: {
          columns,
          steps: steps.map((step) => ({ stepId: step.id, columns })),
          invalidFeatures: [],
          blockedStep: null,
        },
      },
    }),
  );
  await page.goto('/');
  await page.locator('.project-card').click();
  await page
    .getByRole('tab', { name: 'Machine Learning', exact: true })
    .click();
  await page.locator('.laboratory-card').click();
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await expect(
    page.getByText('Anteprima pronta', { exact: true }),
  ).toBeVisible();
}
async function drag(
  page: Page,
  source: Locator,
  target: Locator,
  cancel = false,
) {
  await source.scrollIntoViewIfNeeded();
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    from.x + from.width / 2 + 12,
    from.y + from.height / 2,
    { steps: 5 },
  );
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 20,
  });
  await expect(source).toHaveAttribute('aria-grabbed', 'true');
  const catalogDrag = await source.evaluate((el) =>
    el.classList.contains('catalog-card'),
  );
  if (catalogDrag)
    await expect(page.locator('.sheet-drop-target')).toHaveCount(1);
  else if (await target.evaluate((el) => el.classList.contains('canvas-node')))
    await expect(target.locator('..')).toHaveClass(/drop-target/);
  else await expect(page.locator('.drop-target')).toHaveCount(0);
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(
    page.locator('[data-dnd-dragging], [data-dnd-dropping]'),
  ).toHaveCount(0);
}

test('shows the requested vertical pipeline and preserves toolbar, footer and icons through resize', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await sheet(page);
  await addCanvasItem(page, 'Preprocessing', 'AvgFeatures');
  await page
    .getByRole('group', { name: 'Feature del passaggio' })
    .getByRole('button', { name: 'a', exact: true })
    .click();
  await page.getByLabel('new_feature', { exact: true }).fill('average');
  await confirmCanvas(page);
  await addCanvasItem(page, 'Preprocessing', 'OrdinalEncoder');
  await page
    .getByRole('group', { name: 'Feature del passaggio' })
    .getByRole('button', { name: 'category', exact: true })
    .click();
  await confirmCanvas(page);
  await expect(
    page.getByText('Anteprima pronta', { exact: true }),
  ).toBeVisible();
  for (const name of ['a', 'b', 'c', 'd', 'e']) await addFeature(page, name);
  await addModel(page, 'LightGBM');
  await closeCatalog(page);
  const nodes = page.locator('.transformer-node');
  const first = (await nodes.nth(0).boundingBox())!;
  const second = (await nodes.nth(1).boundingBox())!;
  expect(first.x).toBe(second.x);
  expect(second.y).toBeGreaterThan(first.y + first.height);
  await expect(page.locator('.slot-feature .canvas-node')).toHaveCount(5);
  await expect(page.locator('.transformer-feature-arrow svg')).toHaveCount(1);
  await expect(page.locator('.feature-model-arrow svg')).toHaveCount(1);
  const icon = nodes.first().locator('img');
  await expect(icon).toHaveAttribute('width', '64');
  await nodes.first().hover();
  await expect
    .poll(() => icon.evaluate((el) => getComputedStyle(el).transform))
    .toBe('matrix(1.3, 0, 0, 1.3, 0, 0)');
  await expect(page.getByRole('tooltip')).toContainText('average');
  await page.mouse.move(0, 0);
  await page.screenshot({ path: info.outputPath('experiment-sheet.png') });
  for (const viewport of [
    { width: 1000, height: 600 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(
      page.getByRole('button', { name: 'Tutte le categorie' }),
    ).toBeInViewport();
    await expect(
      page.getByRole('button', { name: 'Lancia Esperimento' }),
    ).toBeInViewport();
    const bounds = (await page.locator('.canvas-viewport').boundingBox())!;
    const footer = (await page.locator('.experiment-footer').boundingBox())!;
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(footer.y);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await icon.evaluate((el) =>
      parseFloat(getComputedStyle(el).transitionDuration),
    ),
  ).toBeLessThan(0.001);
});

test('scrolls the single catalog row in both directions and stops when leaving or opening a dialog', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await sheet(page);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Preprocessing', exact: true })
    .click();
  const row = page.locator('.catalog-items');
  const next = page.getByRole('button', { name: 'Elementi successivi' });
  const previous = page.getByRole('button', { name: 'Elementi precedenti' });
  await expect(previous).toBeDisabled();
  await next.hover();
  await expect
    .poll(() => row.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(120);
  await page.mouse.move(0, 0);
  const stopped = await row.evaluate((el) => el.scrollLeft);
  await page.waitForTimeout(750);
  expect(await row.evaluate((el) => el.scrollLeft)).toBe(stopped);
  await previous.focus();
  await previous.press('Enter');
  expect(await row.evaluate((el) => el.scrollLeft)).toBeLessThan(stopped);
  await previous.hover();
  await expect(previous).toBeDisabled();
  await page
    .getByRole('searchbox', { name: 'Cerca nel catalogo' })
    .fill('OrdinalEncoder');
  await expect(next).toBeDisabled();
  await page
    .getByRole('button', { name: 'OrdinalEncoder', exact: true })
    .click();
  await page.getByRole('button', { name: 'Annulla' }).click();
  await expect(
    page.getByRole('searchbox', { name: 'Cerca nel catalogo' }),
  ).toHaveValue('OrdinalEncoder');
  await page.getByRole('button', { name: 'Tutte le categorie' }).click();
  await expect(
    page
      .getByRole('complementary')
      .getByRole('button', { name: 'Preprocessing', exact: true }),
  ).toBeFocused();
});

test('commits algorithm order but only displays feature order, cancels invalid drags and adds once per drop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await sheet(page);
  for (const name of ['a', 'b', 'c']) await addFeature(page, name);
  await addModel(page, 'XGBoost', '2');
  await addModel(page, 'LightGBM');
  const models = page.locator('.slot-model .canvas-node');
  const features = page.locator('.slot-feature .canvas-node');
  await drag(page, models.nth(1), models.nth(0), true);
  await expect(models.first()).toHaveAttribute('aria-label', 'XGBoost');
  await drag(page, models.nth(1), page.getByRole('complementary'));
  await expect(models.first()).toHaveAttribute('aria-label', 'XGBoost');
  await drag(page, models.nth(1), models.nth(0));
  await expect(models.first()).toHaveAttribute('aria-label', 'LightGBM');
  await drag(page, features.nth(2), features.nth(0));
  await expect(features.first()).toHaveAttribute('aria-label', 'c');
  await closeCatalog(page);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Algoritmi', exact: true })
    .click();
  await page
    .getByRole('searchbox', { name: 'Cerca nel catalogo' })
    .fill('XGBoost');
  await drag(
    page,
    page
      .getByRole('complementary')
      .getByRole('button', { name: 'XGBoost', exact: true }),
    features.first(),
  );
  await expect(page.getByRole('dialog', { name: 'XGBoost' })).toHaveCount(1);
  await confirmCanvas(page);
  await expect(models).toHaveCount(3);
  let payload: Record<string, unknown> = {};
  await page.route('**/experiment-batches', async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({
      status: 409,
      json: { detail: 'Captured configuration' },
    });
  });
  await page.getByRole('button', { name: 'Lancia Esperimento' }).click();
  await expect(page.getByRole('alert')).toContainText('Captured configuration');
  expect(payload).toMatchObject({
    common: { features: ['a', 'b', 'c'] },
    algorithms: [
      { modelAlgorithm: 'LightGBM' },
      { modelAlgorithm: 'XGBoost', hyperparameters: { n_estimators: 2 } },
      { modelAlgorithm: 'XGBoost' },
    ],
  });
});

test('contains long feature names and scrolls long groups independently of the toolbar and footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  const names = Array.from(
    { length: 8 },
    (_, index) => `${index}_feature_${'long_name_'.repeat(16)}`,
  );
  await sheet(page, [...names, 'prob_1']);
  for (const name of names) await addFeature(page, name);
  const nodes = page.locator('.slot-feature .canvas-node');
  await expect(nodes).toHaveCount(names.length);
  await nodes.last().focus();
  await expect(nodes.last()).toBeInViewport();
  await expect(nodes.last().locator('strong')).toHaveText(names[7]);
  await expect(page.getByRole('tooltip')).toContainText('Float64 · Originale');
  await expect(
    page.getByRole('button', { name: 'Tutte le categorie' }),
  ).toBeInViewport();
  await expect(
    page.getByRole('button', { name: 'Lancia Esperimento' }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
