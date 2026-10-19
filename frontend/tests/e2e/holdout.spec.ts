import {
  addCanvasItem,
  addModel,
  addFeature,
  closeCatalog,
} from './canvasActions';
import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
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
    const upload = async (start: number) =>
      page.request
        .post('/api/v1/datasets', {
          multipart: {
            file: {
              name: `holdout-${start}.csv`,
              mimeType: 'text/csv',
              buffer: Buffer.from(
                'x,z,y\n' +
                  Array.from(
                    { length: 80 },
                    (_, i) => `${start + i},1,${2 * (start + i) + 1}`,
                  ).join('\n'),
              ),
            },
          },
        })
        .then((r) => r.json());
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
        .getByRole('button', {
          name: `Apri progetto: Holdout ${width}`,
          exact: true,
        })
        .click();
      await page.getByRole('button', { name: 'Aggiungi test set' }).click();
      await page.getByLabel('Dataset di test').selectOption(holdout.id);
      await page
        .getByRole('button', { name: 'Associa test set', exact: true })
        .click();
      await expect(page.getByText('Test set: holdout-80.csv')).toBeVisible();
      await page
        .getByRole('button', {
          name: 'Apri laboratorio: Holdout flow',
          exact: true,
        })
        .click();
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Transformed source');
      await addCanvasItem(page, 'Trasformazioni Target', 'Log1pTarget');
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
          name: 'Selezione automatica delle feature',
          exact: true,
        })
        .click();
      const selection = page.getByRole('dialog', {
        name: 'Selezione automatica delle feature',
      });
      await selection.getByLabel('Permutazioni per feature').fill('1');
      await selection.getByRole('button', { name: 'Avvia selezione' }).click();
      const detail = page.getByRole('region', { name: 'Dettagli esperimento' });
      await expect(
        detail.getByText(/Nessun’altra feature da eliminare/),
      ).toBeVisible({ timeout: 60000 });
      await expect(detail.getByText('Feature mantenute: x')).toBeVisible();
      await expect(detail.getByText('Feature eliminate: z')).toBeVisible();
      await detail
        .getByRole('button', { name: 'Torna al laboratorio', exact: true })
        .click();
      await expect(search).toHaveValue('Transformed');
      const derived = page.getByRole('row', {
        name: 'Dettagli esperimento Transformed source · Selection 1',
        exact: true,
      });
      await expect(derived).toBeVisible({ timeout: 60000 });
      await page.getByRole('button', { name: 'Vista compatta' }).click();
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
        .getByRole('button', {
          name: `Apri progetto: Holdout ${width}`,
          exact: true,
        })
        .click();
      await page
        .getByRole('button', {
          name: 'Apri laboratorio: Holdout flow',
          exact: true,
        })
        .click();
      await page
        .getByRole('row', {
          name: 'Dettagli esperimento Transformed source',
          exact: true,
        })
        .click();
      await detail
        .getByRole('button', {
          name: 'Cronologia selezioni',
          exact: true,
        })
        .click();
      await expect(
        detail.getByText(/Nessun’altra feature da eliminare/),
      ).toBeVisible();
      await expect(detail.getByText('Feature mantenute: x')).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('selection-progress.png'),
        fullPage: true,
      });
      const history = await page.request
        .get(`/api/v1/laboratories/${lab.id}/feature-selections`)
        .then((r) => r.json());
      expect(history).toHaveLength(1);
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
