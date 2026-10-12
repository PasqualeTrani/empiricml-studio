import {
  addCanvasItem,
  addFeature,
  confirmCanvas,
  launch,
} from './canvasActions';
import { expect, Page, test } from '@playwright/test';

async function createAnalysisLab(page: Page, problem: 'regression' | 'binary') {
  const project = await page.request
    .post('/api/v1/projects', { data: { name: `HPO ${problem}` } })
    .then((r) => r.json());
  const features = Array.from({ length: 10 }, (_, i) => `x${i}`);
  const csv =
    [...features, 'y'].join(',') +
    '\n' +
    Array.from({ length: 80 }, (_, row) =>
      [
        ...features.map((_, col) => ((row + 1) * (col + 3)) % 17),
        problem === 'binary' ? row % 2 : row * 2 + 1,
      ].join(','),
    ).join('\n');
  const dataset = await page.request
    .post('/api/v1/datasets', {
      multipart: {
        file: {
          name: 'analysis.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(csv),
        },
      },
    })
    .then((r) => r.json());
  const lab = await page.request
    .post(`/api/v1/projects/${project.id}/laboratories`, {
      data: {
        name: `Analysis ${problem}`,
        datasetId: dataset.id,
        targetVariable: 'y',
        problem,
        validationMethod: problem === 'binary' ? 'StratifiedKFold' : 'KFold',
        cvFolds: 2,
        metrics:
          problem === 'binary' ? ['ROCAUC', 'Accuracy'] : ['RMSE', 'MAE'],
      },
    })
    .then((r) => r.json());
  return { project, dataset, lab };
}

async function openLab(page: Page, problem: string) {
  await page.goto('/');
  await page
    .getByRole('button', { name: `Apri progetto: HPO ${problem}`, exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Apri laboratorio: Analysis ${problem}`,
      exact: true,
    })
    .click();
}

for (const problem of ['regression', 'binary'] as const) {
  test(`HPO to twenty final importances survives reload for ${problem}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({
      width: problem === 'binary' ? 390 : 1280,
      height: 900,
    });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.abort(),
    );
    const { project, dataset, lab } = await createAnalysisLab(page, problem);
    try {
      await openLab(page, problem);
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page.getByLabel('Nome esperimento').fill('Final feature search');
      await addCanvasItem(page, 'Preprocessing', 'PowerFeatures');
      const picker = page.getByRole('group', { name: 'Feature del passaggio' });
      await picker.getByRole('button', { name: /Seleziona feature/ }).click();
      await picker
        .getByRole('button', { name: 'Seleziona risultati', exact: true })
        .click();
      await page.keyboard.press('Escape');
      await page.getByLabel('suffix', { exact: true }).fill('_sq');
      await confirmCanvas(page);
      await expect(
        page.getByText('Anteprima pronta', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      for (let i = 0; i < 10; i++) {
        await addFeature(page, `x${i}`);
        await addFeature(page, `x${i}_sq`);
      }
      await page.getByRole('tab', { name: 'HPO', exact: true }).click();
      await addCanvasItem(page, 'Algoritmo', 'XGBoost');
      await page
        .getByRole('button', { name: 'Aggiungi parametro HPO' })
        .click();
      await page.getByLabel('Parametro HPO 1').selectOption('n_estimators');
      await page.getByLabel('Candidati HPO 1').fill('[2,4]');
      await expect(
        page.getByText(
          '2 combinazioni · 2 esperimenti · 4 valutazioni sui fold.',
        ),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('hpo-editor.png'),
        fullPage: true,
      });
      await confirmCanvas(page);
      await launch(page);
      const searches = page.getByRole('region', { name: 'Ricerche HPO' });
      await expect(searches.getByText(/2 completate/)).toBeVisible({
        timeout: 60000,
      });
      await expect(searches.getByText(/Migliore disponibile/)).toBeVisible();
      const panel = page.getByRole('region', {
        name: 'Importanza delle feature',
      });
      await expect(panel.getByText(/Tutte le 20 feature finali/)).toBeVisible();
      await panel.getByLabel('Permutazioni per feature').fill('1');
      await panel.getByRole('button', { name: 'Avvia analisi' }).click();
      const table = panel.getByRole('table', {
        name: /Importanza delle feature/,
      });
      await expect(table.getByRole('row')).toHaveCount(21, { timeout: 60000 });
      await expect(
        table.getByRole('rowheader', { name: 'x9_sq', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('feature-importance.png'),
        fullPage: true,
      });
      const history = await page.request
        .get(`/api/v1/laboratories/${lab.id}/feature-importances`)
        .then((r) => r.json());
      const before = await page.request
        .get(`/api/v1/jobs/${history[0].id}`)
        .then((r) => r.json());
      expect(before.result.native.columns).toHaveLength(21);
      await page.reload();
      await openLab(page, problem);
      await panel
        .getByRole('button', { name: /Final feature search.*1 permutazioni/ })
        .click();
      await expect(table.getByRole('row')).toHaveCount(21);
      expect(
        await page.request
          .get(`/api/v1/jobs/${history[0].id}`)
          .then((r) => r.json()),
      ).toEqual(before);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await page.request.delete(`/api/v1/records/${project.id}`);
      await page.request.delete(`/api/v1/records/${dataset.id}`);
    }
  });
}
