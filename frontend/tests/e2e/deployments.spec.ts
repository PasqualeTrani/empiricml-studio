import { expect, test } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';

test('deploys a completed experiment through an isolated custom ETL and exposes its output to Data and dashboards', async ({
  page,
}) => {
  test.setTimeout(180000);
  const { project, dataset, lab } = await laboratory(page);
  try {
    const submitted = await page.request.post(
      `/api/v1/laboratories/${lab.id}/experiments`,
      {
        data: {
          name: 'Deploy candidate',
          modelAlgorithm: 'LinearRegression',
          features: ['x'],
        },
      },
    );
    expect(submitted.status()).toBe(202);
    const experiment = await submitted.json();
    await expect
      .poll(
        async () =>
          (
            await (
              await page.request.get(`/api/v1/jobs/${experiment.id}`)
            ).json()
          ).status,
        { timeout: 60000 },
      )
      .toBe('completed');
    const etlResponse = await page.request.post(
      `/api/v1/projects/${project.id}/etls`,
      {
        data: {
          name: 'Frozen custom pipeline',
          definition: {
            version: 2,
            nodes: [
              {
                id: 'source',
                operation: 'extract',
                parameters: { datasetId: dataset.projectDatasetId },
              },
              {
                id: 'custom',
                operation: 'custom_function',
                parameters: {
                  code: 'def transform(data):\n    return data\n',
                  inputs: [{ edgeId: 'source-custom', argument: 'data' }],
                },
              },
            ],
            edges: [
              {
                id: 'source-custom',
                source: 'source',
                target: 'custom',
                port: 'input',
              },
            ],
            output: 'custom',
          },
        },
      },
    );
    expect(etlResponse.status()).toBe(201);
    const etl = await etlResponse.json();
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page
      .getByRole('tab', { name: 'Machine Learning', exact: true })
      .click();
    await page
      .locator('.laboratory-card')
      .filter({ hasText: lab.name })
      .click();
    const selected = page.getByRole('checkbox', {
      name: 'Seleziona esperimento Deploy candidate',
      exact: true,
    });
    await selected.check();
    await page.getByRole('button', { name: 'Deploy', exact: true }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Deploy esperimento',
      exact: true,
    });
    await dialog
      .getByLabel('Nome', { exact: true })
      .fill('Deployed browser model');
    await dialog
      .getByRole('combobox', { name: 'ETL di training', exact: true })
      .selectOption(etl.id);
    await dialog
      .getByRole('combobox', { name: 'ETL di inferenza', exact: true })
      .selectOption(etl.id);
    await expect(
      dialog.getByText('Pianificazioni autonome sostituite'),
    ).toBeVisible();
    await dialog
      .getByRole('button', { name: 'Crea deploy', exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(selected).toBeChecked();
    const deployment = (
      await (
        await page.request.get(`/api/v1/projects/${project.id}/deployments`)
      ).json()
    )[0];
    await expect
      .poll(
        async () =>
          (
            await (
              await page.request.get(
                `/api/v1/project-datasets/${deployment.outputDatasetId}`,
              )
            ).json()
          ).currentVersionId,
        { timeout: 90000 },
      )
      .toBeTruthy();
    const output = await (
      await page.request.get(
        `/api/v1/project-datasets/${deployment.outputDatasetId}`,
      )
    ).json();
    expect(output.currentVersion.rows).toBe(80);
    expect(
      output.currentVersion.columns.map(
        (column: { name: string }) => column.name,
      ),
    ).toEqual(['x', 'y', 'prediction']);
    const sources = await (
      await page.request.get(`/api/v1/projects/${project.id}/dashboard-sources`)
    ).json();
    expect(
      sources.some((source: { id: string }) => source.id === output.id),
    ).toBe(true);
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page
      .getByRole('tab', { name: 'Machine Learning', exact: true })
      .click();
    await page
      .getByRole('tab', { name: 'Pannello di Controllo', exact: true })
      .click();
    await page.getByRole('button', { name: /Deployed browser model/ }).click();
    await expect(page.getByText(/Modello attivo:/)).toBeVisible();
    await page.getByRole('tab', { name: 'Data', exact: true }).click();
    await page.getByRole('tab', { name: /^Dataset/ }).click();
    await page
      .locator('.etl-resource-grid article')
      .filter({ hasText: output.name })
      .click();
    await expect(
      page.getByRole('columnheader', { name: 'prediction', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});
