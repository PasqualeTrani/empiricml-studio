import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Custom ETL ${Date.now()}` },
    })
  ).json();
  const directoryId = 'da4f5d62-06b7-4d45-84e0-74803df5c86d';
  const connector = await (
    await page.request.post(`/api/v1/projects/${project.id}/connectors`, {
      data: {
        name: 'Source',
        kind: 'local',
        configuration: {
          location: 'browser',
          directory: 'Research',
          directoryId,
        },
      },
    })
  ).json();
  const dataset = await (
    await page.request.post(`/api/v1/projects/${project.id}/datasets/local`, {
      multipart: {
        configuration: JSON.stringify({
          name: 'Input',
          source: {
            connectorId: connector.id,
            directoryId,
            path: 'data.csv',
            format: 'csv',
          },
        }),
        file: {
          name: 'data.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('x\n1\n2\n3\n'),
        },
      },
    })
  ).json();
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get(`/api/v1/jobs/${dataset.operation.id}`)
          ).json()
        ).status,
      { timeout: 40000 },
    )
    .toBe('completed');
  await page.request.post(`/api/v1/projects/${project.id}/etls`, {
    data: {
      name: 'Custom graph',
      definition: {
        version: 2,
        nodes: ['a', 'b', 'c'].map((id) => ({
          id,
          label: id,
          operation: 'extract',
          parameters: { datasetId: dataset.id },
          position: { x: 0, y: 0 },
        })),
        edges: [],
        output: null,
      },
    },
  });
  return project;
}

test('Python editor binds three inputs, formats with undo, previews and reopens', async ({
  page,
}) => {
  const project = await seed(page);
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await page.getByRole('tab', { name: /^ETL/ }).click();
  await page
    .locator('.etl-resource-grid article')
    .filter({ hasText: 'Custom graph' })
    .click();
  await page
    .getByRole('button', { name: 'Aggiungi Funzione Custom', exact: true })
    .click();
  const picker = page.getByRole('dialog', {
    name: 'Scegli dataflow',
    exact: true,
  });
  await picker.getByLabel('c', { exact: true }).check();
  await picker.getByLabel('b', { exact: true }).check();
  await picker.getByRole('button', { name: 'Conferma', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Codice Python' });
  await expect(editor).toContainText('a: pl.LazyFrame');
  const code = 'def renamed(a, c, b):\n return pl.concat([a,c,b])';
  await editor.fill(code);
  await page
    .getByRole('button', { name: 'Formatta codice', exact: true })
    .click();
  await expect(editor).toContainText('pl.concat([a, c, b])');
  await editor.focus();
  await page.keyboard.press('Control+z');
  await expect(editor).toContainText('pl.concat([a,c,b])');
  const validated = page.waitForResponse(
    (response) =>
      response.url().endsWith('/etl-code/validate') &&
      response.request().postDataJSON().code === code + '\n',
  );
  await editor.fill(code + '\n');
  expect((await (await validated).json()).error).toBeNull();
  await page
    .getByRole('dialog', { name: 'Funzione Custom', exact: true })
    .getByRole('button', { name: 'Conferma', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Esegui ETL', exact: true }),
  ).toBeEnabled({ timeout: 40000 });
  await page
    .locator('.etl-diagram-node')
    .filter({ hasText: /^Funzione Custom$/ })
    .focus();
  await expect(page.getByRole('tooltip')).toHaveText(
    'Funzione CustomFunzione custom',
  );
  await page.getByRole('button', { name: 'Anteprima', exact: true }).click();
  await expect(
    page.getByRole('table', { name: 'Anteprima ETL' }).locator('tbody tr'),
  ).toHaveCount(5, { timeout: 40000 });
  await page
    .locator('.etl-diagram-node')
    .filter({ hasText: /^Funzione Custom$/ })
    .dblclick();
  await expect(editor).toContainText('def renamed(a, c, b)');
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(editor).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Funzione Custom', exact: true })
    .getByRole('button', { name: 'Annulla', exact: true })
    .click();
  await page.getByRole('button', { name: 'Esegui ETL', exact: true }).click();
  await expect
    .poll(
      async () => {
        const datasets = await (
          await page.request.get(`/api/v1/projects/${project.id}/datasets`)
        ).json();
        return datasets.find(
          (item: { origin: string }) => item.origin === 'etl',
        )?.currentVersion?.rows;
      },
      { timeout: 40000 },
    )
    .toBe(9);
  expect(
    (await page.request.delete(`/api/v1/records/${project.id}`)).status(),
  ).toBe(204);
});
