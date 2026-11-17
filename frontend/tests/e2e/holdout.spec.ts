import { projectDataset } from './datasetFixture';
import {
  addCanvasItem,
  addModel,
  addFeature,
  closeCatalog,
  confirmCanvas,
} from './canvasActions';
import { expect, test } from './test';

for (const width of [1280]) {
  test(`saved-model selection and external test at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.abort(),
    );
    const project = await page.request
      .post('/api/v1/projects', { data: { name: `Holdout ${width}` } })
      .then((r) => r.json());
    const upload = (start: number) =>
      projectDataset(
        page,
        project.id,
        `holdout-${start}.csv`,
        'x,z,y\n' +
          Array.from(
            { length: 80 },
            (_, i) => `${start + i},1,${2 * (start + i) + 1}`,
          ).join('\n'),
      );
    const train = await upload(0);
    const holdout = await upload(80);
    try {
      const lab = await page.request
        .post(`/api/v1/projects/${project.id}/laboratories`, {
          data: {
            name: 'Holdout flow',
            datasetId: train.id,
            targetVariable: 'y',
            problem: 'regression',
            validationMethod: 'KFold',
            cvFolds: 2,
            metrics: ['RMSE'],
          },
        })
        .then((r) => r.json());
      await page.goto('/');
      await page
        .locator('.project-card')
        .filter({ hasText: `Holdout ${width}` })
        .click();
      await page
        .getByRole('button', { name: 'Laboratori', exact: true })
        .click();
      await page
        .locator('table[aria-label=Laboratori] tbody tr')
        .filter({ hasText: 'Holdout flow' })
        .click();
      await page.getByRole('button', { name: 'Aggiungi test set' }).click();
      await page.getByLabel('Dataset di test').selectOption(holdout.id);
      await page
        .getByRole('button', { name: 'Associa test set', exact: true })
        .click();
      await expect(
        page.getByText('Test set: holdout-80-csv-data.parquet'),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Transformed source');
      await addCanvasItem(page, 'Trasformazioni Target', 'Log1pTarget');
      await confirmCanvas(page);
      await closeCatalog(page);
      await addModel(page, 'DecisionTree');
      await addFeature(page, 'x');
      await addFeature(page, 'z');
      await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
      await page
        .getByRole('checkbox', {
          name: 'Seleziona esperimento Transformed source',
          exact: true,
        })
        .check({ timeout: 60000 });
      const search = page.getByRole('searchbox', { name: 'Cerca esperimenti' });
      await search.fill('Transformed');
      await page
        .getByRole('button', {
          name: 'Selezione Automatica Features',
          exact: true,
        })
        .click();
      const selection = page.getByRole('dialog', {
        name: 'Selezione Automatica Features',
      });
      await selection.getByLabel('Permutazioni per feature').fill('1');
      await selection.getByRole('button', { name: 'Avvia selezione' }).click();
      const detail = page.getByRole('region', { name: 'Dettagli esperimento' });
      await expect(selection).toHaveCount(0);
      await expect(detail).toHaveCount(0);
      await expect(search).toHaveValue('Transformed');
      const derived = page.getByRole('row', {
        name: 'Dettagli esperimento Transformed source · Selection 1',
        exact: true,
      });
      await expect(derived).toBeVisible({ timeout: 60000 });
      await page.getByRole('switch', { name: 'Vista Compatta' }).click();
      await expect(derived.getByRole('cell').nth(4)).not.toBeEmpty();
      await expect(
        page.getByRole('region', { name: 'Valutazione finale sul test set' }),
      ).toHaveCount(0);
      const before = await page.request
        .get(`/api/v1/laboratories/${lab.id}`)
        .then((r) => r.json());
      expect(before.results.rows).toHaveLength(2);
      expect(
        before.experiments.every(
          (experiment: { result: { testEvaluation?: unknown } }) =>
            experiment.result.testEvaluation,
        ),
      ).toBe(true);
      await page.reload();
      await page
        .locator('.project-card')
        .filter({ hasText: `Holdout ${width}` })
        .click();
      await page
        .getByRole('button', { name: 'Laboratori', exact: true })
        .click();
      await page
        .locator('table[aria-label=Laboratori] tbody tr')
        .filter({ hasText: 'Holdout flow' })
        .click();
      await page
        .getByRole('row', {
          name: 'Dettagli esperimento Transformed source',
          exact: true,
        })
        .click();
      await expect(
        detail.getByRole('button', { name: 'Cronologia selezioni' }),
      ).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath('selection-results.png'),
        fullPage: true,
      });
      const history = await page.request
        .get(`/api/v1/laboratories/${lab.id}/feature-selections`)
        .then((r) => r.json());
      expect(history).toHaveLength(1);
      await expect
        .poll(async () =>
          page.request
            .get(`/api/v1/jobs/${history[0].id}`)
            .then((r) => r.json())
            .then((job) => job.status),
        )
        .toBe('completed');
      const result = await page.request
        .get(`/api/v1/jobs/${history[0].id}`)
        .then((r) => r.json());
      expect(result.progress.conclusion).toBe('no-removal');
      expect(result.progress.retained).toEqual(['x']);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await page.request.delete(`/api/v1/records/${project.id}`);
      await page.request.delete(`/api/v1/records/${train.id}`);
      await page.request.delete(`/api/v1/records/${holdout.id}`);
    }
  });
}
