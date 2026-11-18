import { projectDataset } from './datasetFixture';
import { expect, Page } from '@playwright/test';

export async function laboratory(
  page: Page,
  name = 'Launch browser verification',
) {
  const project = await page.request
    .post('/api/v1/projects', { data: { name } })
    .then((r) => r.json());
  const csv =
    'x,y\n' +
    Array.from({ length: 80 }, (_, i) => `${i},${2 * i + 1}`).join('\n');
  const dataset = await projectDataset(page, project.id, 'launch.csv', csv);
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

export async function removeLaboratory(
  page: Page,
  projectId: string,
  datasetId: string,
) {
  // Stop preview requests before waiting for the worker to release the fixture.
  await page.goto('about:blank');
  await expect
    .poll(async () =>
      (await page.request.delete(`/api/v1/records/${projectId}`)).status(),
    )
    .toBe(204);
  expect(
    (await page.request.get(`/api/v1/datasets/${datasetId}`)).status(),
  ).toBe(404);
}
