import { addFeature, addCanvasItem, confirmCanvas } from './canvasActions';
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
  await addFeature(page, 'x');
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
  test(`baseline and multi-run canvas and launch details at ${width}px`, async ({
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
      await page
        .getByRole('tab', { name: 'Esperimento Baseline', exact: true })
        .click();
      await expect(page.getByRole('listitem')).toHaveCount(10);
      await expect(
        page.getByRole('button', { name: /Lancia Esperimento/ }),
      ).toBeInViewport();
      await page.screenshot({
        path: testInfo.outputPath('baseline.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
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
      await page
        .getByRole('tab', { name: 'Esperimento Multiplo', exact: true })
        .click();
      await addCanvasItem(page, 'Algoritmo', 'XGBoost');
      await page
        .getByLabel('Parametro da variare')
        .selectOption('n_estimators');
      await page.getByLabel('Valore 1', { exact: true }).fill('2');
      await page.getByLabel('Valore 2', { exact: true }).fill('4');
      await expect(
        page.getByLabel('n_estimators', { exact: true }),
      ).toBeDisabled();
      await confirmCanvas(page);
      await expect(
        page.getByRole('button', { name: /Lancia Esperimento/ }),
      ).toBeInViewport();
      await page.screenshot({
        path: testInfo.outputPath('multi-run.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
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

for (const zoom of [50, 100, 200]) {
  test(`catalog drop and transformer order at ${zoom}% after panning`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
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
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page.getByText('Anteprima pronta', { exact: true }).waitFor();
      const adjust = zoom < 100 ? 'Riduci zoom' : 'Aumenta zoom';
      for (let i = 0; i < Math.abs(zoom - 100) / 25; i++)
        await page.getByRole('button', { name: adjust }).click();
      const viewport = page.getByLabel('Canvas esperimento', { exact: true });
      const box = (await viewport.boundingBox())!;
      await page.mouse.move(box.x + 5, box.y + 5);
      await page.mouse.down();
      await page.mouse.move(box.x + 25, box.y + 20, { steps: 5 });
      await page.mouse.up();
      await page
        .getByRole('button', { name: 'Aggiungi Preprocessing', exact: true })
        .click();
      const handle = page.getByRole('button', {
        name: 'Trascina StandardScaler',
        exact: true,
      });
      await dragTo(
        page,
        handle,
        page.getByRole('region', { name: 'Preprocessing', exact: true }),
      );
      await expect(
        page.getByRole('dialog', { name: 'StandardScaler' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Annulla', exact: true }).click();
      await expect(
        page.getByRole('article', { name: '1. StandardScaler' }),
      ).toHaveCount(0);
      await expect(
        page
          .getByRole('complementary')
          .getByText('StandardScaler', { exact: true }),
      ).toHaveCount(1);
      await page
        .getByRole('complementary')
        .getByText('StandardScaler', { exact: true })
        .dblclick();
      await confirmCanvas(page);
      await addCanvasItem(page, 'Preprocessing', 'PowerFeatures');
      await confirmCanvas(page);
      const first = page.getByRole('article', {
        name: '1. StandardScaler',
        exact: true,
      });
      const second = page.getByRole('article', {
        name: '2. PowerFeatures',
        exact: true,
      });
      await dragTo(
        page,
        first.getByRole('button', { name: 'Trascina passaggio 1' }),
        second,
      );
      await expect(
        page.getByRole('article', { name: '1. PowerFeatures', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`drag-${zoom}.png`),
        fullPage: true,
      });
      const previews = await page.request
        .get(`/api/v1/laboratories/${lab.id}/experiments`)
        .then((r) => r.json());
      expect(previews).toEqual([]);
    } finally {
      await page.request.delete(`/api/v1/records/${project.id}`);
      await page.request.delete(`/api/v1/records/${dataset.id}`);
    }
  });
}

async function dragTo(
  page: Page,
  source: import('@playwright/test').Locator,
  target: import('@playwright/test').Locator,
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
  await page.mouse.move(
    Math.min(to.x + to.width / 2, 1800),
    to.y + to.height / 2,
    { steps: 20 },
  );
  await page.mouse.up();
}
