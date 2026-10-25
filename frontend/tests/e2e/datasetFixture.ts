import { writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export async function sourceFile(name: string, content: string) {
  await mkdir('.e2e-sources', { recursive: true });
  const path = `${randomUUID()}-${name}`;
  await writeFile(`.e2e-sources/${path}`, content);
  return path;
}
export async function projectDataset(
  page: Page,
  projectId: string,
  name: string,
  content: string,
) {
  const path = await sourceFile(name, content);
  const connectorResponse = await page.request.post(
    `/api/v1/projects/${projectId}/connectors`,
    {
      data: {
        name: 'Browser source',
        kind: 'local',
        configuration: { directory: '.' },
      },
    },
  );
  expect(connectorResponse.status()).toBe(201);
  const connector = await connectorResponse.json();
  const response = await page.request.post(
    `/api/v1/projects/${projectId}/datasets`,
    {
      data: {
        name,
        source: { connectorId: connector.id, path, format: 'csv' },
      },
    },
  );
  expect(response.status()).toBe(201);
  const dataset = await response.json();
  await expect
    .poll(
      async () =>
        (
          await page.request
            .get(`/api/v1/project-datasets/${dataset.id}`)
            .then((r) => r.json())
        ).operation.status,
      { timeout: 40000 },
    )
    .toBe('completed');
  return (
    await page.request
      .get(`/api/v1/project-datasets/${dataset.id}`)
      .then((r) => r.json())
  ).currentVersion;
}
