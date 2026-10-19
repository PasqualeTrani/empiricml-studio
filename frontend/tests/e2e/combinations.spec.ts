import { expect, test } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';
import {
  addCanvasItem,
  addFeature,
  addModel,
  addStep,
  closeCatalog,
  confirmCanvas,
} from './canvasActions';

test('composes 34 experiments and keeps the footer reachable in both themes', async ({
  page,
}, info) => {
  test.setTimeout(180000);
  const { project, dataset, lab } = await laboratory(page);
  try {
    await page.setViewportSize({ width: 1672, height: 941 });
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: 'Launch browser verification' })
      .getByRole('button', { name: 'Visualizza dettagli' })
      .click();
    await page
      .locator('.laboratory-card')
      .filter({ hasText: 'Launch laboratory' })
      .getByRole('button', { name: 'Visualizza dettagli' })
      .click();
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .click();
    await addStep(page, 'PowerFeatures', 'x', '_sq');
    await addStep(page, 'StandardScaler', 'x');
    await addFeature(page, 'x');
    await addFeature(page, 'x_sq');
    await addModel(page, 'DecisionTree');
    await addCanvasItem(page, 'Algoritmi', 'XGBoost');
    for (const [name, values] of [
      ['n_estimators', ['2', '4']],
      ['max_depth', ['1', '2', '3']],
    ] as const) {
      await page
        .getByLabel(`Modalità ${name}`, { exact: true })
        .selectOption('list');
      for (const [index, value] of values.entries()) {
        if (index)
          await page
            .getByRole('button', {
              name: `Aggiungi candidato ${name}`,
              exact: true,
            })
            .click();
        await page
          .getByLabel(`${name} candidato ${index + 1}`, { exact: true })
          .fill(value);
      }
    }
    await confirmCanvas(page);
    await addCanvasItem(page, 'Trasformazioni Target', 'Log1pTarget');
    await addCanvasItem(
      page,
      'Trasformazioni Target',
      'Nessuna trasformazione',
    );
    await closeCatalog(page);
    await page
      .getByRole('button', { name: 'Aggiungi baseline', exact: true })
      .click();
    await expect(page.locator('.baseline-recipes article')).toHaveCount(10);
    await expect(
      page.getByText('34 esperimenti · 68 valutazioni sui fold', {
        exact: true,
      }),
    ).toBeVisible();
    const launch = page.getByRole('button', {
      name: 'Lancia Esperimento',
      exact: true,
    });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(
        (value) =>
          document.documentElement.classList.toggle('dark', value === 'dark'),
        theme,
      );
      for (const width of [1672, 1280, 390]) {
        await page.setViewportSize({ width, height: 941 });
        await expect(launch).toBeInViewport();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: info.outputPath(`combinations-${theme}-${width}.png`),
        });
      }
    }
    await page.setViewportSize({ width: 1672, height: 941 });
    await page.getByRole('button', { name: 'Rimuovi baseline' }).click();
    await page.getByRole('button', { name: 'Mostra catalogo' }).click();
    await page.getByRole('button', { name: '← Tutte le categorie' }).click();
    await page.locator('.experiment-main').evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.screenshot({
      path: info.outputPath('dashboard-reference-dark-1672.png'),
    });
    await closeCatalog(page);
    await page
      .getByRole('button', { name: 'Aggiungi baseline', exact: true })
      .click();
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith('/experiment-batches') &&
        r.request().method() === 'POST',
    );
    await launch.click();
    const batchResponse = await response;
    expect(batchResponse.status()).toBe(202);
    const batch = await batchResponse.json();
    expect(batch.experiments).toHaveLength(34);
    expect(
      new Set(
        batch.experiments.map((e: { batch: { id: string } }) => e.batch.id),
      ),
    ).toEqual(new Set([batch.batchId]));
    await expect
      .poll(
        async () => {
          const jobs = await page.request
            .get(`/api/v1/laboratories/${lab.id}/experiments`)
            .then((r) => r.json());
          return jobs.filter((job: { status: string }) =>
            ['queued', 'running'].includes(job.status),
          ).length;
        },
        { timeout: 90000 },
      )
      .toBe(0);
    const summaries = await page.request
      .get(`/api/v1/laboratories/${lab.id}/hpo-launches`)
      .then((r) => r.json());
    expect(summaries).toHaveLength(2);
    expect(
      summaries.every((summary: { total: number }) => summary.total === 6),
    ).toBe(true);
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});
