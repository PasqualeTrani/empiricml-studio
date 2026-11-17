import { expect, test, Page, Locator } from './test';
import { referenceFixture } from './referenceFixture';
import {
  addCanvasItem,
  addFeature,
  addModel,
  confirmCanvas,
  closeCatalog,
  waitForPreview,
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
  await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
  await page.locator('table[aria-label=Laboratori] tbody tr').click();
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await waitForPreview(page);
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
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.canvas-node[aria-grabbed="true"]')).toHaveCount(
    0,
  );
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
  await waitForPreview(page);
  for (const name of ['a', 'b', 'c', 'd', 'e']) await addFeature(page, name);
  await addModel(page, 'LightGBM');
  await closeCatalog(page);
  const nodes = page.locator('.transformer-node');
  const [first, second] = await nodes.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, height: rect.height };
    }),
  );
  expect(first.x).toBe(second.x);
  expect(second.y).toBeGreaterThan(first.y + first.height);
  const featureBox = (await page
    .locator('.canvas-node.slot-feature')
    .first()
    .boundingBox())!;
  const modelBox = (await page
    .locator('.canvas-node.slot-model')
    .first()
    .boundingBox())!;
  expect(featureBox.x).toBeGreaterThan(first.x);
  expect(modelBox.x).toBeGreaterThan(featureBox.x);
  await expect(page.locator('.canvas-node.slot-feature')).toHaveCount(5);
  await expect(page.locator('.react-flow__edge-path')).toHaveCount(2);
  await expect
    .poll(() =>
      page
        .locator('.react-flow__edge-path')
        .first()
        .evaluate((path) => (path as SVGPathElement).getTotalLength()),
    )
    .toBeGreaterThan(0);
  const icon = nodes.first().locator('img');
  await expect(icon).toHaveClass(/experiment-text-icon/);
  await expect(icon).toHaveAttribute('width', '64');
  await expect(icon).toHaveAttribute('height', '64');
  await nodes.first().hover();
  await expect(
    page.getByRole('tooltip').locator('.experiment-tooltip-card'),
  ).toBeVisible();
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

test('wraps the full catalog and restores category focus', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await sheet(page);
  await expect(page.locator('.canvas-viewport .react-flow__node')).toHaveCount(
    0,
  );
  const catalog = page.getByRole('complementary');
  const categories = catalog.locator('[data-category]');
  await expect(categories).toHaveCount(4);
  const content = (await catalog.locator('.catalog-content').boundingBox())!;
  const left = (await categories.first().boundingBox())!;
  const right = (await categories.last().boundingBox())!;
  expect(
    Math.abs(
      (left.x + right.x + right.width) / 2 - (content.x + content.width / 2),
    ),
  ).toBeLessThan(2);
  await catalog
    .getByRole('button', { name: 'Preprocessing', exact: true })
    .click();
  await expect(catalog.getByRole('searchbox')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Elementi successivi' }),
  ).toHaveCount(0);
  const cards = catalog.locator('.catalog-card');
  expect(await cards.count()).toBeGreaterThan(20);
  const first = (await cards.first().boundingBox())!;
  const last = (await cards.last().boundingBox())!;
  expect(last.y).toBeGreaterThan(first.y);
  for (const card of await cards.all()) {
    await expect(card.locator('img')).toHaveAttribute('width', '32');
    await expect(card.locator('img')).toHaveAttribute('height', '32');
    const bounds = (await card.boundingBox())!;
    expect(bounds.width).toBe(44);
    expect(bounds.height).toBe(44);
    expect(await card.evaluate((el) => getComputedStyle(el).borderWidth)).toBe(
      '0px',
    );
  }
  await catalog
    .getByRole('button', { name: 'Ordinal Encoder', exact: true })
    .click();
  await page.getByRole('button', { name: 'Annulla' }).click();
  await page.getByRole('button', { name: 'Tutte le categorie' }).click();
  await expect(
    catalog.getByRole('button', { name: 'Preprocessing', exact: true }),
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
  const models = page.locator('.canvas-node.slot-model');
  const features = page.locator('.canvas-node.slot-feature');
  await drag(page, models.nth(1), models.nth(0), true);
  await expect(models.first()).toHaveAttribute('aria-label', 'XGBoost');
  await drag(page, models.nth(1), page.getByRole('complementary'));
  await expect(models.first()).toHaveAttribute('aria-label', 'XGBoost');
  await page.getByRole('button', { name: 'Zoom In', exact: true }).click();
  await drag(page, models.nth(1), models.nth(0));
  await expect(models.first()).toHaveAttribute('aria-label', 'LightGBM');
  await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
  await drag(page, features.nth(2), features.nth(0));
  await expect(features.first()).toHaveAttribute('aria-label', 'c');
  await closeCatalog(page);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Algoritmi', exact: true })
    .click();
  await drag(
    page,
    page
      .getByRole('complementary')
      .getByRole('button', { name: 'XGBoost', exact: true }),
    features.first(),
    true,
  );
  await expect(page.locator('[role=dialog]:not(.resource-window)')).toHaveCount(
    0,
  );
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
  for (const name of ['Log1pTarget', 'SqrtTarget']) {
    await addCanvasItem(page, 'Trasformazioni Target', name);
    await confirmCanvas(page);
  }
  const targets = page.locator('.canvas-node.slot-target');
  await drag(page, targets.nth(1), targets.nth(0));
  await expect(targets.first()).toHaveAttribute('aria-label', '√x');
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
    targetTransforms: ['SqrtTarget', 'Log1pTarget'],
    algorithms: [
      { modelAlgorithm: 'LightGBM' },
      { modelAlgorithm: 'XGBoost', hyperparameters: { n_estimators: 2 } },
      { modelAlgorithm: 'XGBoost' },
    ],
  });
});

test('contains long feature names and fits long groups while keeping exact feature names and the footer accessible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  const names = Array.from(
    { length: 8 },
    (_, index) => `${index}_feature_${'long_name_'.repeat(16)}`,
  );
  await sheet(page, [...names, 'prob_1']);
  for (const name of names) await addFeature(page, name);
  const nodes = page.locator('.canvas-node.slot-feature');
  await expect(nodes).toHaveCount(names.length);
  await nodes.last().focus();
  await expect(nodes.last()).toBeInViewport();
  await expect(nodes.last().locator('strong')).toHaveText(names[7]);
  await expect(page.getByRole('tooltip')).toContainText('Float64');
  await expect(page.getByRole('tooltip')).toContainText('Originale');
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

test('keeps zoom and pan on selection, follows tooltips and fits on resize', async ({
  page,
}) => {
  await sheet(page);
  await addFeature(page, 'a');
  await addModel(page, 'XGBoost');
  const viewport = page.locator('.canvas-viewport .react-flow__viewport');
  const transform = () => viewport.getAttribute('style');
  await page.getByRole('button', { name: 'Fit View', exact: true }).click();
  await page.waitForTimeout(250);
  const fitted = await transform();
  await page.getByRole('button', { name: 'Zoom In', exact: true }).click();
  await expect.poll(transform).not.toBe(fitted);
  await page.waitForTimeout(250);
  const zoomed = await transform();
  const node = page.locator('.canvas-node.slot-model');
  await node.click();
  await expect(viewport).toHaveAttribute('style', zoomed!);
  await expect(page.getByRole('tooltip')).toContainText('XGBoost');
  const pane = page.locator('.canvas-viewport .react-flow__pane');
  const rect = (await pane.boundingBox())!;
  await page.mouse.move(rect.x + 20, rect.y + 20);
  await page.mouse.down();
  await page.mouse.move(rect.x + 80, rect.y + 50, { steps: 10 });
  await page.mouse.up();
  await expect.poll(transform).not.toBe(zoomed);
  await node.focus();
  await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
  await node.focus();
  await expect(page.getByRole('tooltip')).toBeInViewport();
  await page.setViewportSize({ width: 1000, height: 500 });
  await expect(
    page.getByRole('button', { name: 'Lancia Esperimento' }),
  ).toBeInViewport();
  await page.getByRole('button', { name: 'Fit View', exact: true }).click();
  await expect(node).toBeInViewport();
});

test('removes repeated algorithms, baseline, transformers, features and explicit targets directly', async ({
  page,
}) => {
  await sheet(page);
  await addFeature(page, 'a');
  await addModel(page, 'XGBoost', '2');
  await addModel(page, 'XGBoost', '4');
  await addCanvasItem(page, 'Algoritmi', 'Baseline native');
  await confirmCanvas(page);
  await addCanvasItem(page, 'Preprocessing', 'StandardScaler');
  await confirmCanvas(page);
  for (const name of ['Log1pTarget', 'Nessuna trasformazione']) {
    await addCanvasItem(page, 'Trasformazioni Target', name);
    await confirmCanvas(page);
  }
  await closeCatalog(page);
  const models = page.locator('.canvas-node.slot-model');
  await models.nth(1).click();
  await page.keyboard.press('Delete');
  await expect(models).toHaveCount(2);
  await expect(
    page.getByLabel('Canvas esperimento', { exact: true }),
  ).toBeFocused();
  await models.first().press('Enter');
  await expect(page.getByLabel('n_estimators', { exact: true })).toHaveValue(
    '2',
  );
  await page.keyboard.press('Escape');
  await models.last().click({ button: 'right' });
  await page.keyboard.press('Escape');
  await expect(models).toHaveCount(2);
  await models.last().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Elimina Elemento' }).click();
  await expect(models).toHaveCount(1);
  for (const kind of ['transformer', 'feature', 'target', 'target']) {
    const nodes = page.locator(`.canvas-node.slot-${kind}[role="button"]`);
    const count = await nodes.count();
    await nodes.first().click();
    await page.keyboard.press('Delete');
    await expect(nodes).toHaveCount(count - 1);
  }
  await expect(page.locator('.canvas-node.slot-target')).toHaveCount(0);
  await expect(
    page.locator('.canvas-node.slot-target[role="button"]'),
  ).toHaveCount(0);
});
