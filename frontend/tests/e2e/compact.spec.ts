import {
  addStep,
  addCanvasItem,
  confirmCanvas,
  closeCatalog,
} from './canvasActions';
import { expectFieldFocus } from './fieldFocus';
import { expect, test, Page, TestInfo } from '@playwright/test';
import {
  Configuration,
  Dataset,
  Laboratory,
  Project,
} from '../../src/types/empiric';

const columns = Array.from({ length: 48 }, (_, i) => ({
  name: `feature_${i}`,
  type: 'Float64',
}));
const dataset: Dataset = {
  id: 'compact-data',
  projectId: 'compact-project',
  latestVersion: true,
  name: 'Long dataset name for compact layout.csv',
  rows: 100,
  columns: [...columns, { name: 'target', type: 'Float64' }],
  preview: Array.from({ length: 20 }, () =>
    Object.fromEntries(columns.map((c, i) => [c.name, i])),
  ),
};
const laboratory: Laboratory = {
  id: 'compact-lab',
  projectId: 'compact-project',
  name: 'Compact laboratory',
  description: '',
  createdAt: '2026-10-08T14:05:58Z',
  updatedAt: '2026-10-08T14:05:58Z',
  datasetId: dataset.id,
  datasetName: dataset.name,
  targetVariable: 'target',
  problem: 'regression',
  validationMethod: 'KFold',
  cvFolds: 5,
  metrics: ['RMSE'],
  comparisonMode: 'threshold',
  comparisonDetail: '1.5%',
  experiments: [],
  results: { columns: [], rows: [] },
};
const configuration: Configuration = {
  name: 'Long pipeline',
  description: 'Preserved description',
  modelAlgorithm: 'XGBoost',
  steps: Array.from({ length: 8 }, (_, i) => ({
    id: `step-${i}`,
    transformer: 'StandardScaler',
    parameters: {
      features: columns.map((c) => c.name),
      suffix: `_scaled_${i}`,
    },
  })),
  features: columns.map((c) => c.name),
  hyperparameters: { n_estimators: 12 },
  earlyStopping: true,
  earlyStoppingRounds: 17,
  validationFraction: 0.25,
  classificationThreshold: 0.5,
};

async function fixture(page: Page, count = 5) {
  const project: Project = {
    id: laboratory.projectId,
    name: 'Compact research',
    description: '',
    createdAt: laboratory.createdAt,
    updatedAt: laboratory.updatedAt,
    laboratories: Array.from({ length: count }, (_, i) => ({
      ...laboratory,
      id: `compact-lab-${i}`,
      name: `Laboratory ${i + 1}`,
    })),
  };
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.route('**/api/v1/projects', (route) =>
    route.fulfill({ json: [project] }),
  );
  await page.route('**/api/v1/datasets', (route) =>
    route.fulfill({ json: [dataset] }),
  );
  await page.route('**/api/v1/datasets/compact-data', (route) =>
    route.fulfill({ json: dataset }),
  );
  let steps = configuration.steps;
  await page.route('**/api/v1/laboratories/*/previews', (route) => {
    steps = route.request().postDataJSON().steps;
    return route.fulfill({ json: { id: 'compact-preview' } });
  });
  await page.route('**/api/v1/jobs/compact-preview', (route) =>
    route.fulfill({
      json: {
        status: 'completed',
        result: {
          columns: dataset.columns,
          invalidFeatures: [],
          blockedStep: null,
          steps: steps.map((step) => ({
            stepId: step.id,
            columns: dataset.columns,
            created: [],
            replaced: [],
            removed: [],
          })),
        },
      },
    }),
  );
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Compact research' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
}

async function geometry(page: Page, desktop: boolean) {
  const panel = page.locator('.creation-panel');
  expect(
    await panel.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (desktop) {
    expect(
      await panel.evaluate(
        (element) => element.scrollHeight <= element.clientHeight + 1,
      ),
    ).toBe(true);
    await expect(panel.locator('.modal-heading')).toBeInViewport();
    await expect(panel.locator('.modal-actions')).toBeInViewport();
    for (const heading of await panel.locator('.creation-column h3').all()) {
      await expect(heading).toBeInViewport();
    }
    const boxes = await panel.locator('.creation-column').evaluateAll((items) =>
      items.map((item) => {
        const { x, y, width } = item.getBoundingClientRect();
        return { x, y, width };
      }),
    );
    expect(boxes).toHaveLength(3);
    expect(Math.abs(boxes[0].y - boxes[2].y)).toBeLessThan(2);
    expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x);
    expect(boxes[1].x + boxes[1].width).toBeLessThanOrEqual(boxes[2].x);
  }
}

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(name, { path, contentType: 'image/png' });
}

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 1000, height: 768 },
  { width: 390, height: 844 },
  { width: 640, height: 360 },
]) {
  test(`compact forms preserve inputs and fit at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    await fixture(page);
    await page
      .getByRole('button', { name: 'Nuovo Laboratorio', exact: true })
      .click();
    await expect(
      page.getByText(/The dataset and evaluation protocol/),
    ).toHaveCount(0);
    await page.getByLabel('Dataset', { exact: true }).selectOption(dataset.id);
    await page.getByLabel('Nome laboratorio').fill('Temporal laboratory');
    await page
      .getByLabel('Descrizione', { exact: true })
      .fill('Preserved laboratory description');
    await page
      .getByLabel('Problema', { exact: true })
      .selectOption('regression');
    await page
      .getByRole('combobox', { name: 'Validazione', exact: true })
      .selectOption('TimeSeriesSplit');
    await page
      .getByRole('combobox', { name: 'Confronto', exact: true })
      .selectOption('statistical');
    await page.getByLabel('RMSE', { exact: true }).check();
    await page.getByText('Schema e prime 20 righe', { exact: true }).click();
    const desktop = viewport.width >= 1280;
    await geometry(page, desktop);
    await expectFieldFocus(page, page.getByLabel('Alpha (%)'));
    await expect(page.locator('input[type="date"]').first()).toHaveCSS(
      'color-scheme',
      'light',
    );
    await capture(page, info, 'laboratory-light');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await expectFieldFocus(page, page.getByLabel('Alpha (%)'));
    await expect(page.locator('input[type="date"]').first()).toHaveCSS(
      'color-scheme',
      'dark',
    );
    await capture(page, info, 'laboratory-dark');
    await page.evaluate(() =>
      document.documentElement.classList.remove('dark'),
    );
    await page.getByText('Schema e prime 20 righe', { exact: true }).click();
    await expect(page.getByLabel('Nome laboratorio')).toHaveValue(
      'Temporal laboratory',
    );
    await page.keyboard.press('Escape');
    await page
      .locator('.laboratory-card')
      .filter({ hasText: 'Laboratory 1' })
      .getByRole('button', { name: 'Visualizza dettagli' })
      .click();
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .click();
    await expect(
      page.getByText(/Seleziona le feature del modello\./),
    ).toHaveCount(0);
    await expect(
      page.getByText('Anteprima pronta', { exact: true }),
    ).toBeVisible();
    await capture(page, info, 'experiment-initial-light');
    await closeCatalog(page);
    await page
      .getByRole('button', { name: 'Aggiungi Features', exact: true })
      .click();
    const back = page.getByRole('button', { name: 'Torna al laboratorio' });
    expect(
      await back.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return button.contains(
          document.elementFromPoint(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2,
          ),
        );
      }),
    ).toBe(true);
    await closeCatalog(page);
    for (let i = 0; i < 8; i++)
      await addStep(page, 'StandardScaler', 'feature_0', `_scaled_${i}`);
    await page
      .getByRole('button', { name: 'Aggiungi Features', exact: true })
      .click();
    for (const column of columns)
      await page
        .getByRole('button', { name: column.name, exact: true })
        .dblclick();
    await closeCatalog(page);
    await addCanvasItem(page, 'Algoritmi', 'CatBoost');
    await page.getByText('Parametri avanzati', { exact: true }).click();
    await page
      .getByLabel('Modalità monotone_constraints', { exact: true })
      .selectOption('fixed');
    const parameter = page.getByLabel('monotone_constraints', { exact: true });
    await parameter.fill('[1,');
    await page.getByText('Parametri avanzati', { exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setViewportSize(viewport);
    await page.getByText('Parametri avanzati', { exact: true }).click();
    await expect(parameter).toHaveValue('[1,');
    await parameter.fill('[]');
    await expectFieldFocus(page, parameter);
    await capture(page, info, 'algorithm-dialog');
    await confirmCanvas(page);
    await page.getByText('Vista', { exact: true }).click();
    await page.getByRole('button', { name: 'Adatta alla vista' }).click();
    await page
      .getByRole('button', { name: /Lancia Esperimento/ })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole('button', { name: /Lancia Esperimento/ }),
    ).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await capture(page, info, 'experiment-expanded-light');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await capture(page, info, 'experiment-expanded-dark');
    await page.getByRole('button', { name: 'Torna al laboratorio' }).click();
  });
}

for (const count of [4, 5, 6]) {
  test(`${count} laboratory cards fill complete and incomplete rows`, async ({
    page,
  }, info) => {
    await fixture(page, count);
    for (const width of [1920, 1280, 1000, 768, 390]) {
      await page.setViewportSize({ width, height: 1080 });
      const capacity = width >= 1280 ? 3 : width >= 768 ? 2 : 1;
      await expect
        .poll(() =>
          page.locator('.laboratory-card').evaluateAll((cards) => {
            const top = cards[0].getBoundingClientRect().top;
            return cards.filter(
              (card) => card.getBoundingClientRect().top === top,
            ).length;
          }),
        )
        .toBe(capacity);
      const layout = await page
        .locator('.laboratory-grid')
        .evaluate((grid) => ({
          width: grid.clientWidth,
          cards: [...grid.children].map((card) => {
            const { x, y, width } = card.getBoundingClientRect();
            return { x, y, width };
          }),
        }));
      const rows = [...new Set(layout.cards.map((card) => card.y))];
      for (const y of rows) {
        const row = layout.cards.filter((card) => card.y === y);
        expect(row.length).toBeLessThanOrEqual(capacity);
        expect(
          row.reduce((sum, card) => sum + card.width, 0) +
            (row.length - 1) * 16,
        ).toBeCloseTo(layout.width, 0);
        expect(
          Math.max(...row.map((card) => card.width)) -
            Math.min(...row.map((card) => card.width)),
        ).toBeLessThan(1);
      }
      expect(
        layout.cards.filter((card) => card.y === layout.cards[0].y),
      ).toHaveLength(capacity);
      await capture(page, info, `laboratories-${width}`);
    }
  });
}
