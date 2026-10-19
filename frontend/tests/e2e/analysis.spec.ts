import {
  addCanvasItem,
  closeCatalog,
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
    .locator('.project-card')
    .filter({ hasText: `HPO ${problem}` })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: `Analysis ${problem}` })
    .getByRole('button', { name: 'Visualizza dettagli' })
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
    const hpoRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/hpo-launches'))
        hpoRequests.push(request.url());
    });
    const { project, dataset, lab } = await createAnalysisLab(page, problem);
    try {
      await openLab(page, problem);
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Final feature search');
      await addCanvasItem(page, 'Preprocessing', 'PowerFeatures');
      const picker = page.getByRole('group', { name: 'Feature del passaggio' });
      for (let i = 0; i < 10; i++)
        await picker
          .getByRole('button', { name: `x${i}`, exact: true })
          .click();
      await page.getByLabel('suffix', { exact: true }).fill('_sq');
      await confirmCanvas(page);
      await expect(
        page.getByText('Anteprima pronta', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      await page
        .getByRole('button', { name: 'Aggiungi Features', exact: true })
        .click();
      for (let i = 0; i < 10; i++) {
        await page
          .getByRole('button', { name: `x${i}`, exact: true })
          .dblclick();
        await page
          .getByRole('button', { name: `x${i}_sq`, exact: true })
          .dblclick();
      }
      await closeCatalog(page);
      await addCanvasItem(page, 'Algoritmi', 'XGBoost');
      await page
        .getByLabel('Modalità n_estimators', { exact: true })
        .selectOption('list');
      await page
        .getByLabel('n_estimators candidato 1', { exact: true })
        .fill('2');
      await page
        .getByRole('button', { name: 'Aggiungi candidato n_estimators' })
        .click();
      await page
        .getByLabel('n_estimators candidato 2', { exact: true })
        .fill('4');
      await expect(
        page.getByText(
          '2 combinazioni · 2 esperimenti · 4 valutazioni sui fold.',
        ),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('hpo-editor.png'),
        fullPage: true,
      });
      await expect(page.getByLabel('Metrica HPO')).toHaveCount(0);
      await confirmCanvas(page);
      await launch(page);
      await expect(
        page.getByRole('region', { name: 'Ricerche HPO' }),
      ).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const summaries = await page.request
              .get(`/api/v1/laboratories/${lab.id}/hpo-launches`)
              .then((r) => r.json());
            return summaries[0]?.counts.completed;
          },
          { timeout: 60000 },
        )
        .toBe(2);
      const summaries = await page.request
        .get(`/api/v1/laboratories/${lab.id}/hpo-launches`)
        .then((r) => r.json());
      expect(summaries[0].best).toBeNull();
      expect(summaries[0].launch.primaryMetric).toBeNull();
      expect(hpoRequests).toEqual([]);
      const checkbox = page
        .getByRole('checkbox', {
          name: /Seleziona esperimento Final feature search/,
        })
        .first();
      await checkbox.check();
      await page
        .getByRole('button', { name: 'Importanza delle feature', exact: true })
        .click();
      const dialog = page.getByRole('dialog', {
        name: 'Importanza delle feature',
      });
      await dialog.getByLabel('Permutazioni per feature').fill('1');
      await dialog.getByRole('button', { name: 'Avvia analisi' }).click();
      const panel = page.getByRole('region', { name: 'Dettagli esperimento' });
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
      await page
        .getByRole('row', {
          name: `Dettagli esperimento ${before.name}`,
          exact: true,
        })
        .first()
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
