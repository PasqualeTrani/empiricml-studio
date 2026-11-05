import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
});

async function jobResult(page: Page, job: { id: string }) {
  let result: {
    status: string;
    result: { snapshotId: string };
    error?: string;
  };
  await expect
    .poll(
      async () => {
        result = await (
          await page.request.get(`/api/v1/jobs/${job.id}`)
        ).json();
        if (['failed', 'interrupted'].includes(result.status))
          throw new Error(result.error);
        return result.status;
      },
      { timeout: 60000 },
    )
    .toBe('completed');
  return result!.result;
}

async function fixture(page: Page, name: string, csv: string) {
  const project = await (
    await page.request.post('/api/v1/projects', { data: { name } })
  ).json();
  const directoryId = 'e21b3462-63f3-4554-9c0b-b40233c1c0e5';
  const connector = await (
    await page.request.post(`/api/v1/projects/${project.id}/connectors`, {
      data: {
        name: 'Snapshot fixture',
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
          name: 'Snapshot rows',
          source: {
            connectorId: connector.id,
            directoryId,
            path: 'rows.csv',
            format: 'csv',
          },
        }),
        file: {
          name: 'rows.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(csv),
        },
      },
    })
  ).json();
  await jobResult(page, dataset.operation);
  const notebook = await (
    await page.request.post(`/api/v1/projects/${project.id}/diagrams`, {
      data: {
        title: name,
        definition: { version: 2, shapes: [], connections: [] },
      },
    })
  ).json();
  const definition = {
    version: 2,
    nodes: [
      {
        id: 'source',
        operation: 'extract',
        parameters: { datasetId: dataset.id },
      },
    ],
    edges: [],
    output: 'source',
  };
  return { project, notebook, definition };
}

async function openNotebook(page: Page, name: string) {
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: name }).click();
  await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page
    .getByRole('button', { name: new RegExp(`${name} Modificato`) })
    .click();
}

async function saveShapes(
  page: Page,
  notebook: { id: string },
  snapshots: string[],
  width: number,
  height: number,
) {
  const response = await page.request.put(`/api/v1/diagrams/${notebook.id}`, {
    data: {
      title: 'Snapshot verification',
      revision: 1,
      definition: {
        version: 2,
        connections: [],
        shapes: snapshots.map((snapshotId, index) => ({
          id: `chart-${index}`,
          kind: 'chart',
          snapshotId,
          x: (index % 5) * (width + 20),
          y: Math.floor(index / 5) * (height + 20),
          width,
          height,
        })),
      },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
}

// Keep the collection card title aligned with the project name for navigation.
async function nameNotebook(page: Page, id: string, title: string) {
  const value = await (await page.request.get(`/api/v1/diagrams/${id}`)).json();
  await page.request.put(`/api/v1/diagrams/${id}`, {
    data: { title, definition: value.definition, revision: value.revision },
  });
}

test('twenty PNGs transfer no observations and pan/zoom submit no computation', async ({
  page,
}) => {
  test.setTimeout(180000);
  const name = 'Twenty immutable images';
  const csv =
    'x,y\n' +
    Array.from({ length: 1000 }, (_, i) => `${i},${Math.sin(i / 20)}`).join(
      '\n',
    );
  const { project, notebook, definition } = await fixture(page, name, csv);
  try {
    const ids: string[] = [];
    for (let index = 0; index < 20; index++) {
      const job = await (
        await page.request.post(`/api/v1/diagrams/${notebook.id}/charts`, {
          data: {
            definition,
            chart: {
              kind: 'trend',
              title: `Image ${index + 1}`,
              x: 'x',
              y: ['y'],
            },
          },
        })
      ).json();
      ids.push((await jobResult(page, job)).snapshotId);
    }
    await saveShapes(page, notebook, ids, 560, 420);
    await nameNotebook(page, notebook.id, name);
    const requests: string[] = [];
    const responses: { url: string; bytes: number }[] = [];
    page.on('request', (request) => {
      if (/\/charts|\/queries/.test(request.url()))
        requests.push(`${request.method()} ${request.url()}`);
    });
    page.on('response', async (response) => {
      if (response.url().includes('/charts/'))
        responses.push({
          url: response.url(),
          bytes: (await response.body()).length,
        });
    });
    const started = Date.now();
    await openNotebook(page, name);
    const images = page.locator('.notebook-chart img');
    await expect(images).toHaveCount(20);
    await expect
      .poll(() =>
        images.evaluateAll(
          (items) =>
            items.filter(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth === 1600,
            ).length,
        ),
      )
      .toBe(20);
    const loadedMs = Date.now() - started;
    const count = requests.length;
    await page.getByRole('button', { name: 'Mano', exact: true }).click();
    const canvas = page.locator('.diagram-canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 50);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 70, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(1000);
    expect(requests).toHaveLength(count);
    expect(requests.some((request) => request.startsWith('POST'))).toBe(false);
    const metrics = await page.evaluate(() => ({
      heapBytes: (
        performance as Performance & { memory?: { usedJSHeapSize: number } }
      ).memory?.usedJSHeapSize,
    }));
    await writeFile(
      test.info().outputPath('notebook-browser-metrics.json'),
      JSON.stringify({ loadedMs, ...metrics, responses }, null, 2),
    );
    await page.screenshot({
      path: test.info().outputPath('notebook-twenty-png.png'),
    });
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});

test('wide snapshot reaches the last row and column with a bounded mounted grid', async ({
  page,
}) => {
  test.setTimeout(120000);
  const name = 'Windowed snapshot table';
  const responseBytes: number[] = [];
  page.on('response', async (response) => {
    if (response.url().includes('/jobs/')) {
      const body = await response.body();
      if (JSON.parse(body.toString()).result?.rows instanceof Array)
        responseBytes.push(body.length);
    }
  });
  const columns = Array.from({ length: 30 }, (_, i) => `c${i}`);
  const csv =
    columns.join(',') +
    '\n' +
    Array.from({ length: 5000 }, (_, row) =>
      columns.map((_, column) => row + column * 10000).join(','),
    ).join('\n');
  const { project, notebook, definition } = await fixture(page, name, csv);
  try {
    const job = await (
      await page.request.post(`/api/v1/diagrams/${notebook.id}/charts`, {
        data: {
          definition,
          chart: { kind: 'table', title: 'Windowed data', columns },
        },
      })
    ).json();
    await saveShapes(
      page,
      notebook,
      [(await jobResult(page, job)).snapshotId],
      1000,
      500,
    );
    await nameNotebook(page, notebook.id, name);
    await openNotebook(page, name);
    await expect(page.getByText('5000 righe · 30 colonne')).toBeVisible();
    await page.getByLabel('Vai alla riga').fill('5000');
    await page.getByRole('button', { name: 'Vai', exact: true }).click();
    const grid = page.getByRole('grid', { name: 'Windowed data' });
    await grid.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    await expect(
      grid.getByRole('gridcell', { name: '294999', exact: true }),
    ).toBeVisible();
    const mountedCells = await grid.getByRole('gridcell').count();
    expect(mountedCells).toBeLessThan(300);
    await page.getByText('Filtri e ordinamento', { exact: true }).click();
    await page.getByLabel('Colonna filtro').selectOption('c0');
    await page.getByLabel('Condizione').selectOption('gt');
    await page.getByLabel('Valore filtro').fill('4996');
    await page.getByRole('button', { name: 'Applica filtro' }).click();
    await expect(page.getByText('3 righe · 30 colonne')).toBeVisible({
      timeout: 30000,
    });
    await expect(
      grid.getByRole('gridcell', { name: '4997', exact: true }),
    ).toBeVisible();
    expect(responseBytes.length).toBeGreaterThan(0);
    expect(Math.max(...responseBytes)).toBeLessThanOrEqual(1024 * 1024);
    await writeFile(
      test.info().outputPath('notebook-table-metrics.json'),
      JSON.stringify({ mountedCells, responseBytes }, null, 2),
    );
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});
