import { expect, test } from './test';
import { laboratory, removeLaboratory } from './canvasLaboratory';
import { addFeature, addModel } from './canvasActions';

// Exercise the shared canvas against real persisted snapshots and worker artifacts.
test('creates a pipeline, trains twice and keeps one editable collection row', async ({
  page,
}) => {
  page.setDefaultTimeout(30_000);
  const { project, dataset } = await laboratory(
    page,
    'Pipeline canvas verification',
  );
  try {
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: 'Pipeline', exact: true }).click();
    await page
      .locator('.resource-collection-header')
      .getByRole('button', { name: 'Pipeline', exact: true })
      .click();
    await page
      .getByRole('textbox', { name: 'Nome', exact: true })
      .fill('Production linear');
    await page
      .getByRole('combobox', { name: 'Dataset di Training', exact: true })
      .selectOption(dataset.projectDatasetId);
    await page
      .getByRole('combobox', { name: 'Target', exact: true })
      .selectOption('y');
    await expect(
      page.getByLabel('Editor pipeline', { exact: true }),
    ).toHaveAttribute('data-preview-ready', 'true');
    await addFeature(page, 'x');
    await addModel(page, 'LinearRegression');
    await page
      .getByRole('button', { name: 'Lancia Training', exact: true })
      .click();
    const pipelines = () =>
      page.request
        .get(`/api/v1/projects/${project.id}/pipelines`)
        .then((r) => r.json());
    await expect
      .poll(async () => (await pipelines())[0]?.operation?.status)
      .toBe('completed');
    const record = (await pipelines())[0];
    const row = page.getByRole('row', {
      name: 'Production linear',
      exact: true,
    });
    await expect(row.getByRole('status')).toHaveCount(0);
    await row.click();
    await page
      .getByRole('textbox', { name: 'Descrizione', exact: true })
      .fill('Saved separately');
    await page.getByRole('button', { name: 'Salva', exact: true }).click();
    await expect.poll(async () => (await pipelines())[0].revision).toBe(2);
    await page
      .getByRole('button', { name: 'Lancia Training', exact: true })
      .click();
    await expect
      .poll(async () => {
        const runs = await page.request
          .get(`/api/v1/pipelines/${record.id}/runs`)
          .then((r) => r.json());
        return runs.filter(
          (run: { status: string }) => run.status === 'completed',
        ).length;
      })
      .toBe(2);
    await expect(
      page.getByRole('row', { name: 'Production linear', exact: true }),
    ).toHaveCount(1);
    const created = await page.request.post(
      `/api/v1/projects/${project.id}/etls`,
      {
        data: {
          name: 'Model inference',
          definition: {
            version: 2,
            nodes: [
              {
                id: 'source',
                operation: 'extract',
                parameters: { datasetId: dataset.projectDatasetId },
              },
              {
                id: 'model',
                operation: 'pipeline',
                parameters: {
                  pipelineId: record.id,
                  predictionColumn: 'prediction',
                },
              },
            ],
            edges: [{ id: 'edge', source: 'source', target: 'model' }],
            output: 'model',
          },
        },
      },
    );
    expect(created.status()).toBe(201);
    await page.getByRole('button', { name: 'ETL', exact: true }).click();
    await page
      .getByRole('row', { name: 'Model inference', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Aggiungi Pipeline' }),
    ).toBeVisible();
    const latestModel = (await pipelines())[0].latestSuccessfulRunId;
    const acceptingPreview = page.waitForResponse(
      (response) =>
        response.url().endsWith('/previews') &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Anteprima', exact: true }).click();
    const previewJob = await (await acceptingPreview).json();
    expect(previewJob.modelVersions).toEqual({ model: latestModel });
    await expect
      .poll(
        async () => {
          const job = await page.request
            .get(`/api/v1/jobs/${previewJob.id}`)
            .then((response) => response.json());
          return { status: job.status, error: job.error };
        },
        { timeout: 60000 },
      )
      .toEqual({ status: 'completed', error: null });
    await expect(
      page
        .getByRole('table', { name: 'Anteprima ETL' })
        .getByRole('columnheader', { name: /prediction/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Chiudi finestra' }).click();
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});

test('training from an experiment preserves laboratory state on cancel', async ({
  page,
}) => {
  page.setDefaultTimeout(30_000);
  const { project, dataset, lab } = await laboratory(
    page,
    'Pipeline experiment verification',
  );
  try {
    const experiment = await page.request
      .post(`/api/v1/laboratories/${lab.id}/experiments`, {
        data: {
          name: 'Training source',
          modelAlgorithm: 'LinearRegression',
          features: ['x'],
        },
      })
      .then((r) => r.json());
    await expect
      .poll(
        async () =>
          (
            await page.request
              .get(`/api/v1/jobs/${experiment.id}`)
              .then((r) => r.json())
          ).status,
      )
      .toBe('completed');
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
    await page.getByRole('row', { name: lab.name, exact: true }).click();
    await page
      .getByRole('searchbox', { name: 'Cerca esperimenti' })
      .fill('Training');
    await page
      .getByRole('checkbox', {
        name: 'Seleziona esperimento Training source',
        exact: true,
      })
      .check();
    await page.getByRole('switch', { name: 'Vista Compatta' }).click();
    await page.getByRole('button', { name: 'Training', exact: true }).click();
    await expect(
      page.getByRole('combobox', { name: 'Target', exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole('combobox', { name: 'Dataset di Training', exact: true }),
    ).toHaveValue(dataset.projectDatasetId);
    await page
      .getByRole('button', { name: 'Torna al laboratorio', exact: true })
      .click();
    await expect(
      page.getByRole('searchbox', { name: 'Cerca esperimenti' }),
    ).toHaveValue('Training');
    await expect(
      page.getByRole('switch', { name: 'Vista Compatta' }),
    ).toBeChecked();
    await expect(
      page.getByRole('checkbox', {
        name: 'Seleziona esperimento Training source',
        exact: true,
      }),
    ).toBeChecked();
    await page.getByRole('button', { name: 'Training', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Lancia Training', exact: true }),
    ).toBeEnabled();
    await page
      .getByRole('button', { name: 'Lancia Training', exact: true })
      .click();
    await expect(
      page.getByRole('table', { name: 'Pipeline', exact: true }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const list = await page.request
          .get(`/api/v1/projects/${project.id}/pipelines`)
          .then((r) => r.json());
        return list[0]?.operation?.status;
      })
      .toBe('completed');
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});
