import { verifyEtlToolbar } from './etlToolbar';
import { expect, test, type Page, type Locator } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
});

async function waitJob(page: Page, id: string) {
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`/api/v1/jobs/${id}`)).json()).status,
      { timeout: 40000 },
    )
    .toBe('completed');
  return (await (await page.request.get(`/api/v1/jobs/${id}`)).json()).result;
}
async function seed(page: Page) {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Notebook charts verification ${test.info().title}` },
    })
  ).json();
  const directoryId = 'e21b3462-63f3-4554-9c0b-b40233c1c0e5';
  const connector = await (
    await page.request.post(`/api/v1/projects/${project.id}/connectors`, {
      data: {
        name: 'Chart inputs',
        kind: 'local',
        configuration: {
          location: 'browser',
          directory: 'Research',
          directoryId,
        },
      },
    })
  ).json();
  const source = {
    connectorId: connector.id,
    directoryId,
    path: 'data.csv',
    format: 'csv',
  };
  const csv =
    'x,y,z,group\n' +
    Array.from(
      { length: 60 },
      (_, index) =>
        `${index},${index * 2},${index * 3},${index % 2 ? 'a' : 'b'}`,
    ).join('\n');
  const response = await page.request.post(
    `/api/v1/projects/${project.id}/datasets/local`,
    {
      multipart: {
        configuration: JSON.stringify({ name: 'Chart source', source }),
        file: {
          name: 'data.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(csv),
        },
      },
    },
  );
  expect(response.status(), await response.text()).toBe(201);
  const dataset = await response.json();
  await waitJob(page, dataset.operation.id);
  return { project, dataset, source };
}
async function prepare(page: Page, datasetId: string) {
  const notebookViewport = page.locator(
    '.diagram-canvas .react-flow__viewport',
  );
  const originalViewport = await notebookViewport.getAttribute('style');
  await page
    .getByRole('button', { name: 'Aggiungi grafico', exact: true })
    .click();
  const builder = page.getByRole('dialog', {
    name: 'Grafico Notebook',
    exact: true,
  });
  await verifyEtlToolbar(page, builder);
  await builder
    .getByRole('button', { name: 'Aggiungi Estrai', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(2);
  const node = page.getByRole('dialog', { name: 'Estrai', exact: true });
  await expect(node).toBeVisible();
  await node
    .getByRole('combobox', { name: 'Dataset', exact: true })
    .selectOption(datasetId);
  await node.getByRole('button', { name: 'Conferma', exact: true }).click();
  await expect(node).toHaveCount(0);
  await expect(
    builder.getByRole('button', { name: 'Anteprima nodo' }),
  ).toBeEnabled({ timeout: 20000 });
  await builder.getByRole('button', { name: 'Anteprima nodo' }).click();
  await expect(builder.getByText('5 righe di 4 colonne')).toBeVisible({
    timeout: 20000,
  });
  await expect(notebookViewport).toHaveAttribute('style', originalViewport!);
  await expect(
    builder.getByRole('switch', { name: 'Disposizione verticale' }),
  ).toHaveCount(0);
  await builder
    .getByRole('button', { name: 'Annotazioni', exact: true })
    .click();
  await builder.getByRole('button', { name: 'Rettangolo con testo' }).click();
  const origin = builder.locator('.etl-diagram-node').first();
  await origin.focus();
  await origin.press('Alt+ArrowRight');
  await expect(notebookViewport).toHaveAttribute('style', originalViewport!);
  await builder.getByRole('tab', { name: 'Configura il grafico' }).click();
  await builder.getByRole('tab', { name: 'Prepara i dati' }).click();
  await expect(builder.locator('.etl-diagram .knowledge-shape')).toHaveCount(1);
  await expect(builder.getByText('5 righe di 4 colonne')).toBeVisible();
  await builder.getByRole('tab', { name: 'Configura il grafico' }).click();
  return builder;
}
async function addColumn(group: Locator, value: string, index: number) {
  await group
    .getByRole('button', { name: 'Aggiungi colonna', exact: true })
    .click();
  await group
    .getByRole('combobox', { name: `Colonna ${index}`, exact: true })
    .click();
  await group.getByRole('searchbox').fill(value);
  await group.getByRole('option', { name: value, exact: true }).click();
}

for (const kind of ['trend', 'bar', 'scatter', 'histogram', 'table', 'pivot']) {
  test(`Notebook ${kind}: prepare, preview, save, reopen and cancel edits`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    page.setDefaultTimeout(15000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const { project, dataset, source } = await seed(page);
    try {
      await page.goto('/');
      await page
        .locator('.project-card')
        .filter({ hasText: project.name })
        .click();
      await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
      await page.getByRole('tab', { name: 'Notebook', exact: true }).click();
      await page
        .getByRole('button', { name: 'Nuovo notebook', exact: true })
        .click();
      const builder = await prepare(page, dataset.id);
      await builder.getByLabel('Tipo di grafico').selectOption(kind);
      await builder.getByLabel('Titolo', { exact: true }).fill(`Saved ${kind}`);
      if (kind === 'pivot') {
        await addColumn(
          builder.getByRole('group', { name: 'Dimensioni di riga' }),
          'group',
          1,
        );
        await builder
          .getByRole('button', { name: 'Aggiungi misura', exact: true })
          .click();
        await builder.getByLabel('Aggregazione 1').selectOption('mean');
        await builder
          .getByRole('combobox', { name: 'Misura 1', exact: true })
          .selectOption('y');
      } else if (kind === 'table') {
        const fields = builder.getByRole('group', {
          name: 'Colonne in ordine',
        });
        await addColumn(fields, 'y', 1);
        await addColumn(fields, 'x', 2);
      } else {
        await builder
          .getByRole('combobox', {
            name: kind === 'histogram' ? 'Colonna numerica' : 'Asse X',
            exact: true,
          })
          .selectOption('x');
        if (kind !== 'histogram') {
          const fields = builder.getByRole('group', { name: 'Misure Y' });
          await addColumn(fields, 'y', 1);
          await addColumn(fields, 'z', 2);
          await builder.getByLabel('Serie (opzionale)').selectOption('group');
        }
      }
      await builder
        .getByRole('button', { name: 'Genera anteprima', exact: true })
        .click();
      await expect(
        builder.getByRole('button', { name: 'Inserisci nel Notebook' }),
      ).toBeEnabled({ timeout: 30000 });
      if (kind === 'table') {
        await expect(builder.getByText('60 righe · 2 colonne')).toBeVisible();
        await builder.getByLabel('Vai alla riga').fill('60');
        await builder.getByRole('button', { name: 'Vai', exact: true }).click();
        await expect(
          builder.getByRole('gridcell', { name: '118', exact: true }),
        ).toBeVisible();
      } else if (kind === 'pivot') {
        await expect(
          builder.getByRole('gridcell', { name: '60', exact: true }),
        ).toBeVisible();
        await builder
          .getByRole('gridcell', { name: '60', exact: true })
          .click();
        await expect(
          builder.getByRole('grid', { name: 'Righe di dettaglio ETL' }),
        ).toBeVisible();
        await builder.getByRole('button', { name: 'Chiudi dettaglio' }).click();
      } else if (kind !== 'histogram') {
        await expect(builder.getByRole('img')).toHaveAttribute(
          'aria-label',
          /120 valori/,
        );
      }
      const imageUrl = ['table', 'pivot'].includes(kind)
        ? null
        : await builder.getByRole('img').getAttribute('src');
      await builder
        .getByRole('button', { name: 'Inserisci nel Notebook' })
        .click();
      if (imageUrl)
        await expect(page.locator('.notebook-chart img')).toHaveAttribute(
          'src',
          imageUrl,
        );
      await expect(builder).toHaveCount(0);
      await expect(
        page.locator('.react-flow__node-chart.selected'),
      ).toHaveCount(1);
      await expect(page.getByText('Salvato', { exact: true })).toBeVisible();
      const notebooks = await (
        await page.request.get(`/api/v1/projects/${project.id}/diagrams`)
      ).json();
      const path = `/api/v1/diagrams/${notebooks[0].id}`;
      const before = await (await page.request.get(path)).json();
      expect(before.definition.version).toBe(2);
      expect(
        await (
          await page.request.get(`/api/v1/projects/${project.id}/etls`)
        ).json(),
      ).toHaveLength(0);
      expect(
        await (
          await page.request.get(`/api/v1/projects/${project.id}/datasets`)
        ).json(),
      ).toHaveLength(1);
      await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
      await page
        .getByRole('button', { name: /Nuovo notebook Modificato/ })
        .click();
      await expect(page.locator('.notebook-chart h3')).toHaveText(
        `Saved ${kind}`,
      );
      await page
        .getByRole('button', { name: 'Modifica grafico', exact: true })
        .click();
      await builder.getByLabel('Titolo', { exact: true }).fill('Cancelled');
      await page.keyboard.press('Escape');
      await expect(builder).toHaveCount(0);
      expect((await (await page.request.get(path)).json()).definition).toEqual(
        before.definition,
      );
      if (kind === 'trend') {
        const oldId = before.definition.shapes[0].snapshotId;
        const oldAsset = await (
          await page.request.get(`${path}/charts/${oldId}`)
        ).json();
        expect(Object.values(oldAsset.definition.layout.flowOrigins)).toEqual([
          { x: 24, y: 0 },
        ]);
        expect(oldAsset.definition.annotations.shapes).toHaveLength(1);
        const refresh = await page.request.post(
          `/api/v1/project-datasets/${dataset.id}/refreshes/local`,
          {
            multipart: {
              source: JSON.stringify(source),
              file: {
                name: 'data.csv',
                mimeType: 'text/csv',
                buffer: Buffer.from('x,y,z,group\n100,200,300,a\n'),
              },
            },
          },
        );
        expect(refresh.status()).toBe(202);
        await waitJob(page, (await refresh.json()).id);
        expect(
          await (await page.request.get(`${path}/charts/${oldId}`)).json(),
        ).toEqual(oldAsset);
        await page
          .getByRole('button', { name: 'Modifica grafico', exact: true })
          .click();
        await builder
          .getByRole('button', { name: 'Rigenera', exact: true })
          .click();
        await expect(builder.getByRole('img')).toHaveAttribute(
          'aria-label',
          /2 valori/,
          { timeout: 30000 },
        );
        expect(
          (await (await page.request.get(path)).json()).definition.shapes[0]
            .snapshotId,
        ).toBe(oldId);
        await builder
          .getByRole('button', { name: 'Inserisci nel Notebook' })
          .click();
        await expect(page.getByText('Salvato', { exact: true })).toBeVisible();
        expect(
          (await (await page.request.get(path)).json()).definition.shapes[0]
            .snapshotId,
        ).not.toBe(oldId);
        await page
          .getByRole('button', { name: 'Annulla', exact: true })
          .click();
        await expect(
          page.locator('.notebook-chart').getByRole('img'),
        ).toHaveAttribute('aria-label', /120 valori/);
        await page.getByRole('button', { name: 'Ripeti', exact: true }).click();
        await expect(
          page.locator('.notebook-chart').getByRole('img'),
        ).toHaveAttribute('aria-label', /2 valori/);
      }
      await page.setViewportSize({ width: 1000, height: 650 });
      await page.getByRole('button', { name: 'Adatta alla vista' }).click();
      await expect(page.locator('.notebook-chart')).toBeInViewport();
      expect(errors).toEqual([]);
      if (kind === 'trend')
        await page.screenshot({ path: '/tmp/notebook-chart-preview.png' });
    } finally {
      await expect
        .poll(
          async () =>
            (
              await page.request.delete(`/api/v1/records/${project.id}`)
            ).status(),
          { timeout: 30000 },
        )
        .toBe(204);
    }
  });
}
