import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const createdProjects: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of createdProjects.splice(0)) {
    await expect
      .poll(
        async () => (await request.delete(`/api/v1/records/${id}`)).status(),
        { timeout: 30000 },
      )
      .toBe(204);
  }
});
test.setTimeout(120000);

async function dataset(request: APIRequestContext, projectId: string) {
  const directoryId = randomUUID();
  const connection = await request.post(
    `/api/v1/projects/${projectId}/connectors`,
    {
      data: {
        name: 'Dashboard source',
        kind: 'local',
        configuration: {
          location: 'browser',
          directoryId,
          directory: 'Dashboard fixtures',
        },
      },
    },
  );
  expect(connection.status()).toBe(201);
  const connector = await connection.json();
  const response = await request.post(
    `/api/v1/projects/${projectId}/datasets/local`,
    {
      multipart: {
        configuration: JSON.stringify({
          name: 'Measurements',
          source: {
            connectorId: connector.id,
            directoryId,
            path: 'measurements.csv',
            format: 'csv',
          },
        }),
        file: {
          name: 'measurements.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('category,x,y\na,1,2\na,3,6\nb,5,10\n'),
        },
      },
    },
  );
  expect(response.status()).toBe(201);
  const data = await response.json();
  await expect
    .poll(
      async () =>
        (
          await (
            await request.get(`/api/v1/project-datasets/${data.id}`)
          ).json()
        ).currentVersionId,
      { timeout: 30000 },
    )
    .toBeTruthy();
}

test('dashboard creation, layout, filters, publication, copies and desktop navigation', async ({
  page,
}, info) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Dashboard browser ${Date.now()}` },
    })
  ).json();
  createdProjects.push(project.id);
  await dataset(page.request, project.id);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: /Dashboard/ }).click();
  await page
    .getByRole('button', { name: 'Nuova dashboard', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Nuova dashboard' });
  await dialog
    .getByLabel('Titolo', { exact: true })
    .fill('Performance overview');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Crea dashboard' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Titolo dashboard' }),
  ).toHaveValue('Performance overview');
  await page.getByRole('button', { name: 'Barre', exact: true }).click();
  await page
    .getByRole('listbox', { name: 'Dimensioni', exact: true })
    .selectOption('category');
  await expect(page.locator('.dashboard-chart canvas')).toHaveCount(1);
  await page.getByRole('button', { name: 'KPI', exact: true }).click();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('3');
  await expect(page.getByText('Bozza salvata', { exact: true })).toBeVisible();
  const dashboards = await (
    await page.request.get(`/api/v1/projects/${project.id}/dashboards`)
  ).json();
  const id = dashboards[0].id;
  const read = async () =>
    (await page.request.get(`/api/v1/dashboards/${id}`)).json();
  const before = await read();
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/query'))
      requests.push(request.postData() || '');
  });
  const tile = page.getByLabel('Elemento KPI', { exact: true });
  const bounds = await tile.locator('.dashboard-drag').boundingBox();
  expect(bounds).toBeTruthy();
  await page.mouse.move(bounds!.x + 35, bounds!.y + 12);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + 40, bounds!.y + 18);
  await page.mouse.move(bounds!.x + 35, bounds!.y + 190, { steps: 16 });
  await page.mouse.up();
  await expect
    .poll(async () => (await read()).draft.pages[0].items[1].layout.y)
    .not.toBe(before.draft.pages[0].items[1].layout.y);
  expect((await read()).draft.pages[0].items[1].layout.x).toBe(
    before.draft.pages[0].items[1].layout.x,
  );
  expect(requests).toHaveLength(0);
  const sizeBefore = (await read()).draft.pages[0].items[1].layout.h;
  await tile.locator('.react-resizable-handle').scrollIntoViewIfNeeded();
  const resize = await tile.locator('.react-resizable-handle').boundingBox();
  expect(resize).toBeTruthy();
  await page.mouse.move(
    resize!.x + resize!.width / 2,
    resize!.y + resize!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(resize!.x + 20, resize!.y + 70, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => (await read()).draft.pages[0].items[1].layout.h)
    .not.toBe(sizeBefore);
  expect(requests).toHaveLength(0);
  await tile.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: 'Pubblica', exact: true }).click();
  await expect(page.getByText('Pubblicata · consultazione')).toBeVisible();
  await page.getByText('Filtri comuni (0)', { exact: true }).click();
  await page
    .getByLabel('Filtri comuni: colonna', { exact: true })
    .selectOption('category');
  await page.getByLabel('Filtri comuni: valori', { exact: true }).fill('a');
  await page.getByRole('button', { name: 'Applica filtro' }).click();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('2');
  await page.getByRole('button', { name: 'Righe di KPI' }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Righe di dettaglio' })
      .getByText('2 righe'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Chiudi', exact: true }).click();
  await page.getByRole('button', { name: 'Modifica bozza' }).click();
  await page.getByRole('button', { name: '+ Pagina', exact: true }).click();
  await page.getByRole('button', { name: 'Testo', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Corpo documento' })
    .fill('Dashboard notes');
  await page.getByRole('button', { name: 'Immagine', exact: true }).click();
  await page.getByLabel('Immagine PNG / JPEG', { exact: true }).setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgOLHlPwAExAJ8ikSkogAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(page.locator('.dashboard-image')).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.dashboard-image')
        .evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBe(1);
  await page.getByRole('button', { name: '← Data', exact: true }).click();
  await page
    .getByRole('button', { name: 'Performance overview Pubblicata' })
    .click();
  await expect(page.getByText('Pubblicata · consultazione')).toBeVisible();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('3');
  await expect(
    page.getByRole('button', { name: 'Nuova pagina', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Modifica bozza' }).click();
  await page.getByRole('button', { name: 'Nuova pagina', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Corpo documento' }),
  ).toContainText('Dashboard notes');
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.getByLabel('Elemento Immagine', { exact: true }).click();
  await expect(page.locator('.dashboard-inspector')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('dashboard-1000.png'),
    fullPage: true,
  });
  expect(
    requests.every((body) => JSON.parse(body).definition.pages.length === 1),
  ).toBe(true);
  await page.getByRole('button', { name: 'Duplica dashboard' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Titolo dashboard' }),
  ).toHaveValue('Performance overview — copia');
  await expect(page.getByText('Bozza salvata', { exact: true })).toBeVisible();
});
