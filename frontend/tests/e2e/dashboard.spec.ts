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
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

async function dataset(
  request: APIRequestContext,
  projectId: string,
  name = 'Measurements',
) {
  const directoryId = randomUUID();
  const connection = await request.post(
    `/api/v1/projects/${projectId}/connectors`,
    {
      data: {
        name: `Dashboard source ${name}`,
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
          name,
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

test('dashboard creation, layout, filters, locking, copies and desktop navigation', async ({
  page,
}, info) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Dashboard browser ${Date.now()}` },
    })
  ).json();
  createdProjects.push(project.id);
  await dataset(page.request, project.id);
  await dataset(page.request, project.id, 'Extra dataset');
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
  await dialog.getByRole('checkbox', { name: /^Measurements/ }).check();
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
  await expect(page.getByText('Salvata', { exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: 'Filtro', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Colonna filtro', exact: true }),
  ).toBeVisible({ timeout: 5000 });
  await page
    .getByRole('combobox', { name: 'Colonna filtro', exact: true })
    .selectOption('category');
  await page.getByRole('button', { name: 'Blocca modifiche' }).click();
  await expect(
    page.getByRole('button', { name: 'Modifica dashboard' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Valori: Filtro' }).click();
  const filtered = page.waitForResponse(
    (response) =>
      response.url().endsWith('/query') &&
      response.request().postDataJSON().filters?.[0]?.values.includes('a'),
  );
  await page.getByLabel('a', { exact: true }).check();
  const results = await (await filtered).json();
  const bar = before.draft.pages[0].items.find(
    (item: { kind: string }) => item.kind === 'bar',
  );
  expect(results[bar.id].data.rows).toHaveLength(1);
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('2');
  await expect(page.getByRole('button', { name: 'Righe di KPI' })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('button', { name: 'Azzera esplorazione' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Modifica dashboard' }).click();
  await page
    .getByLabel('Elemento Filtro', { exact: true })
    .locator('.dashboard-drag')
    .click();
  await page.getByLabel('Visualizzazione filtro').selectOption('buttons');
  await expect(
    page.getByRole('button', { name: 'a', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'b', exact: true }).click();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('3');
  await page.getByRole('button', { name: 'a', exact: true }).click();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('1');
  await page
    .getByRole('button', { name: 'Aggiungi pagina', exact: true })
    .click();
  await page.getByRole('button', { name: 'Testo', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Testo di Testo' })
    .fill('Dashboard notes');
  await page
    .getByRole('button', { name: 'Torna alle dashboard', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Performance overview', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Modifica dashboard' }),
  ).toBeVisible();
  await expect(page.locator('.dashboard-kpi strong')).toHaveText('3');
  await expect(
    page.getByRole('button', { name: 'Nuova pagina', exact: true }),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Modifica dashboard' }).click();
  await page.getByRole('button', { name: 'Nuova pagina', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Testo di Testo' }),
  ).toHaveValue('Dashboard notes');
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.getByLabel('Elemento Testo', { exact: true }).click();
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
  await expect(page.getByText('Salvata', { exact: true })).toBeVisible();
});

test('canvas keeps a 16px inspector gap through viewport, zoom and page format changes', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Dashboard geometry ${Date.now()}` },
    })
  ).json();
  createdProjects.push(project.id);
  await dataset(page.request, project.id);
  const sources = await (
    await page.request.get(`/api/v1/projects/${project.id}/dashboard-sources`)
  ).json();
  const dashboard = await (
    await page.request.post(`/api/v1/projects/${project.id}/dashboards`, {
      data: { title: 'Geometry', datasetIds: [sources[0].id] },
    })
  ).json();
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: /Dashboard/ }).click();
  await page.getByRole('button', { name: 'Geometry', exact: true }).click();
  await page.getByRole('button', { name: 'Modifica dashboard' }).click();
  await page.getByRole('button', { name: 'Testo', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Testo di Testo' })
    .fill('  First\n\nLast  ');
  await expect(page.getByText('Salvata', { exact: true })).toBeVisible();
  const read = async () =>
    (await page.request.get(`/api/v1/dashboards/${dashboard.id}`)).json();
  const original = (await read()).draft.pages[0].items;
  for (const width of [1000, 1280, 1920]) {
    await page.setViewportSize({ width, height: 600 });
    for (const zoom of [1, 1.25]) {
      await page.locator('.dashboard-workspace').evaluate((element, zoom) => {
        element.style.zoom = String(zoom);
      }, zoom);
      await expect
        .poll(async () => {
          const canvas = await page.locator('.dashboard-canvas').boundingBox();
          const inspector = await page
            .locator('.dashboard-inspector')
            .boundingBox();
          return (inspector!.x - canvas!.x - canvas!.width) / zoom;
        })
        .toBeCloseTo(16, 0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
  }
  await page.locator('.dashboard-workspace').evaluate((element) => {
    element.style.zoom = '1';
  });
  expect((await read()).draft.pages[0].items).toEqual(original);
  await page.locator('.dashboard-canvas').click({ position: { x: 5, y: 350 } });
  for (const size of ['400', '1920']) {
    await page.getByLabel('Larghezza', { exact: true }).fill(size);
    await page.getByLabel('Larghezza', { exact: true }).blur();
    await expect
      .poll(async () => {
        const canvas = await page.locator('.dashboard-canvas').boundingBox();
        const inspector = await page
          .locator('.dashboard-inspector')
          .boundingBox();
        return inspector!.x - canvas!.x - canvas!.width;
      })
      .toBeCloseTo(16, 0);
  }
  expect((await read()).draft.pages[0].items).toEqual(original);
});

test('reorders across tiles with one undo, cancels gestures, and targets context menus', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Dashboard gestures ${Date.now()}` },
    })
  ).json();
  createdProjects.push(project.id);
  await dataset(page.request, project.id);
  const sources = await (
    await page.request.get(`/api/v1/projects/${project.id}/dashboard-sources`)
  ).json();
  const dashboard = await (
    await page.request.post(`/api/v1/projects/${project.id}/dashboards`, {
      data: { title: 'Gestures', datasetIds: [sources[0].id] },
    })
  ).json();
  dashboard.draft.pages[0].height = 600;
  dashboard.draft.pages[0].items = ['Alpha', 'Beta', 'Gamma'].map(
    (title, index) => ({
      id: title,
      title,
      kind: 'text',
      textFormat: 'plain',
      markdown: '',
      layout: { x: 0, y: index * 10, w: 8, h: 10 },
    }),
  );
  const saved = await page.request.put(`/api/v1/dashboards/${dashboard.id}`, {
    data: {
      title: dashboard.title,
      draft: dashboard.draft,
      revision: dashboard.revision,
      mutationId: randomUUID(),
    },
  });
  expect(saved.status()).toBe(200);
  const initial = await saved.json();
  const read = async () =>
    (await page.request.get(`/api/v1/dashboards/${dashboard.id}`)).json();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: /Dashboard/ }).click();
  await page.getByRole('button', { name: 'Gestures', exact: true }).click();
  await page.getByRole('button', { name: 'Modifica dashboard' }).click();
  const alpha = page.getByLabel('Elemento Alpha', { exact: true });
  const beta = page.getByLabel('Elemento Beta', { exact: true });
  async function startCrossing() {
    const from = await alpha.locator('.dashboard-drag').boundingBox();
    const to = await beta.boundingBox();
    await page.mouse.move(from!.x + 30, from!.y + 10);
    await page.mouse.down();
    await page.mouse.move(from!.x + 31, from!.y + 16);
    await page.mouse.move(to!.x + 30, to!.y + to!.height * 0.75, { steps: 12 });
    expect((await alpha.boundingBox())!.y).toBeGreaterThan(from!.y + 40);
  }
  await startCrossing();
  expect((await read()).revision).toBe(initial.revision);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await read()).draft.pages[0].items).toEqual(
    initial.draft.pages[0].items,
  );
  await startCrossing();
  await page.mouse.up();
  await expect
    .poll(async () =>
      (await read()).draft.pages[0].items.map(
        (item: { layout: { y: number } }) => item.layout.y,
      ),
    )
    .toEqual([10, 0, 20]);
  expect((await read()).revision).toBe(initial.revision + 1);
  await alpha.focus();
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => (await read()).draft.pages[0].items)
    .toEqual(initial.draft.pages[0].items);
  await startCrossing();
  const canvas = await page.locator('.dashboard-canvas').boundingBox();
  await page.mouse.move(canvas!.x + canvas!.width + 50, canvas!.y + 30);
  await page.mouse.up();
  expect((await read()).draft.pages[0].items).toEqual(
    initial.draft.pages[0].items,
  );
  await beta.locator('.dashboard-drag').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplica elemento' }).click();
  await expect(page.getByLabel('Elemento Beta', { exact: true })).toHaveCount(
    2,
  );
  await page.getByLabel('Elemento Gamma', { exact: true }).focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Elimina elemento' }).click();
  await expect(page.getByLabel('Elemento Gamma', { exact: true })).toHaveCount(
    0,
  );
  const text = page.getByRole('textbox', { name: 'Testo di Alpha' });
  await text.fill('  First\n\nLast  ');
  await text.press('End');
  await text.pressSequentially('!');
  await text.press('Control+z');
  await expect(text).toHaveValue('  First\n\nLast  ');
  await expect(page.getByLabel('Elemento Alpha', { exact: true })).toHaveCount(
    1,
  );
  const catalogText = page.getByRole('button', { name: 'Testo', exact: true });
  await catalogText.dragTo(page.locator('.dashboard-header'));
  await expect(page.locator('.dashboard-tile')).toHaveCount(3);
  const surface = page.locator('.dashboard-canvas');
  const surfaceBounds = await surface.boundingBox();
  await catalogText.dragTo(surface, {
    targetPosition: {
      x: surfaceBounds!.width * 0.75,
      y: surfaceBounds!.height * 0.5,
    },
  });
  await expect(page.locator('.dashboard-tile')).toHaveCount(4);
  await expect(page.getByLabel('Elemento Testo', { exact: true })).toHaveCount(
    1,
  );
});

test('collection cards use three columns at desktop widths and deletion does not open the dashboard', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Dashboard cards ${Date.now()}` },
    })
  ).json();
  createdProjects.push(project.id);
  await dataset(page.request, project.id);
  await dataset(page.request, project.id, 'Secondary');
  const sources = await (
    await page.request.get(`/api/v1/projects/${project.id}/dashboard-sources`)
  ).json();
  for (const title of [
    'A long dashboard title that wraps across multiple lines without breaking the card',
    'Second',
    'Third',
    'Fourth',
  ]) {
    expect(
      (
        await page.request.post(`/api/v1/projects/${project.id}/dashboards`, {
          data: {
            title,
            datasetIds: sources.map((source: { id: string }) => source.id),
          },
        })
      ).status(),
    ).toBe(201);
  }
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: /Dashboard/ }).click();
  for (const width of [1000, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const cards = page.locator('.dashboard-card');
    await expect(cards).toHaveCount(4);
    const boxes = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width };
      }),
    );
    expect(boxes[1].y).toBeCloseTo(boxes[0].y);
    expect(boxes[2].y).toBeCloseTo(boxes[0].y);
    expect(boxes[3].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[1].x - boxes[0].x - boxes[0].width).toBeCloseTo(16);
    await expect(cards.first()).toContainText('Measurements');
    await expect(cards.first()).toContainText('Secondary');
    await expect(cards.first()).toContainText('1 pagina');
    await expect(cards.first().locator('time')).toContainText('UTC');
  }
  await page
    .getByRole('button', { name: 'Elimina dashboard Second', exact: true })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Titolo dashboard' }),
  ).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible();
});
