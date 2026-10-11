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
  const configuration = {
    name: 'Final feature search',
    description: '',
    modelAlgorithm: 'XGBoost',
    steps: [
      {
        id: 'square',
        transformer: 'PowerFeatures',
        parameters: { features, suffix: '_sq' },
      },
    ],
    features: [...features, ...features.map((name) => `${name}_sq`)],
    hyperparameters: {},
    earlyStopping: true,
    earlyStoppingRounds: 2,
    validationFraction: 0.2,
    classificationThreshold: 0.7,
    editor: {
      mode: 'hpo',
      parameter: '',
      values: [],
      hpo: {
        parameters: [{ name: 'n_estimators', values: [2, 4] }],
        searchType: 'grid',
        randomSeed: 0,
        primaryMetric: lab.metrics[0],
      },
    },
  };
  expect(
    (
      await page.request.post(`/api/v1/laboratories/${lab.id}/pipelines`, {
        data: configuration,
      })
    ).status(),
  ).toBe(201);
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
      await page
        .getByLabel('Bozze salvate')
        .selectOption({ label: 'Final feature search' });
      await expect(page.getByLabel('Modalità esperimento')).toHaveValue('hpo');
      await expect(
        page.getByText(
          '2 combinazioni · 2 esperimenti · 4 valutazioni sui fold.',
        ),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath('hpo-editor.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Avvia 2 esperimenti' }).click();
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
