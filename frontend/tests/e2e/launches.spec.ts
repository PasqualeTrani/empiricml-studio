import { expect, test, Page } from '@playwright/test';

async function laboratory(page: Page) {
  const project = await page.request
    .post('/api/v1/projects', { data: { name: 'Launch browser verification' } })
    .then((r) => r.json());
  const csv =
    'x,y\n' +
    Array.from({ length: 80 }, (_, i) => `${i},${2 * i + 1}`).join('\n');
  const dataset = await page.request
    .post('/api/v1/datasets', {
      multipart: {
        file: {
          name: 'launch.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(csv),
        },
      },
    })
    .then((r) => r.json());
  const lab = await page.request
    .post(`/api/v1/projects/${project.id}/laboratories`, {
      data: {
        name: 'Launch laboratory',
        datasetId: dataset.id,
        targetVariable: 'y',
        problem: 'regression',
        validationMethod: 'KFold',
        cvFolds: 2,
        metrics: ['RMSE'],
      },
    })
    .then((r) => r.json());
  return { project, dataset, lab };
}
async function openEditor(page: Page) {
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await expect(page.getByText('Anteprima pronta', { exact: true })).toBeVisible(
    { timeout: 30000 },
  );
  const picker = page.getByRole('group', {
    name: 'Feature del modello',
    exact: true,
  });
  await picker.getByRole('button', { name: /Seleziona feature/ }).click();
  await picker.getByRole('checkbox', { name: 'x', exact: true }).check();
  await page.keyboard.press('Escape');
}
async function completed(page: Page, labId: string, total: number) {
  await expect
    .poll(
      async () => {
        const jobs = await page.request
          .get(`/api/v1/laboratories/${labId}/experiments`)
          .then((r) => r.json());
        return jobs.filter(
          (job: { status: string }) => job.status === 'completed',
        ).length;
      },
      { timeout: 90000 },
    )
    .toBe(total);
}

for (const width of [390, 1280]) {
  test(`baseline and multi-run editor, drafts and launch details at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.abort(),
    );
    const { project, dataset, lab } = await laboratory(page);
    try {
      await page.goto('/');
      await page
        .getByRole('button', {
          name: 'Apri progetto: Launch browser verification',
          exact: true,
        })
        .click();
      await page
        .getByRole('button', {
          name: 'Apri laboratorio: Launch laboratory',
          exact: true,
        })
        .click();
      await openEditor(page);
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Baseline comparison');
      await page.getByLabel('Modalità esperimento').selectOption('baseline');
      await expect(page.getByRole('listitem')).toHaveCount(10);
      await expect(
        page.getByRole('button', { name: 'Avvia 10 esperimenti' }),
      ).toBeInViewport();
      await page.screenshot({
        path: testInfo.outputPath('baseline.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Avvia 10 esperimenti' }).click();
      await completed(page, lab.id, 10);
      await page.reload();
      await page
        .getByRole('button', {
          name: 'Apri progetto: Launch browser verification',
          exact: true,
        })
        .click();
      await page
        .getByRole('button', {
          name: 'Apri laboratorio: Launch laboratory',
          exact: true,
        })
        .click();
      await page
        .getByRole('row', {
          name: 'Dettagli esperimento Baseline comparison · linear_regression_base',
          exact: true,
        })
        .press('Enter');
      await expect(
        page.getByRole('heading', { name: 'Lancio Baseline' }),
      ).toBeVisible();
      await expect(
        page.getByText('Baseline comparison · 1 di 10'),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Chiudi', exact: true }).click();
      await openEditor(page);
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Tree comparison');
      await page.getByLabel('Modalità esperimento').selectOption('multi-run');
      await page
        .getByLabel('Parametro da variare')
        .selectOption('n_estimators');
      await page.getByLabel('Valore 1', { exact: true }).fill('2');
      await page.getByLabel('Valore 2', { exact: true }).fill('4');
      await expect(
        page.getByLabel('n_estimators', { exact: true }),
      ).toBeDisabled();
      await page.getByRole('button', { name: 'Salva bozza' }).click();
      await expect(page.getByText('Bozza salvata.')).toBeVisible();
      await page.getByLabel('Modalità esperimento').selectOption('single');
      await page
        .getByLabel('Bozze salvate')
        .selectOption({ label: 'Tree comparison' });
      await expect(page.getByLabel('Valore 2', { exact: true })).toHaveValue(
        '4',
      );
      await expect(
        page.getByRole('button', { name: 'Avvia 2 esperimenti' }),
      ).toBeInViewport();
      await page.screenshot({
        path: testInfo.outputPath('multi-run.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Avvia 2 esperimenti' }).click();
      await completed(page, lab.id, 12);
      await expect(
        page.getByRole('row', {
          name: 'Dettagli esperimento Tree comparison · n_estimators=4',
          exact: true,
        }),
      ).toBeVisible({ timeout: 10000 });
      await page
        .getByRole('row', {
          name: 'Dettagli esperimento Tree comparison · n_estimators=4',
          exact: true,
        })
        .press('Enter');
      await expect(page.getByText('Tree comparison · 2 di 2')).toBeVisible();
      await expect(
        page.getByText('n_estimators=4', { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    } finally {
      await page.request.delete(`/api/v1/records/${project.id}`);
      await page.request.delete(`/api/v1/records/${dataset.id}`);
    }
  });
}
