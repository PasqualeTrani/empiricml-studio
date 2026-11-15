import { expect, test, type Page } from '@playwright/test';

async function checkGrid(page: Page, count: number) {
  const grid = page.locator('.collection-grid:visible');
  await expect(grid).toHaveCount(1);
  await expect(grid.locator(':scope > *')).toHaveCount(count);
  for (const width of [1000, 1280, 1920]) {
    await page.setViewportSize({ width, height: 1080 });
    const capacity = width < 1024 ? 2 : 3;
    await expect
      .poll(() =>
        grid.evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(' ').length,
        ),
      )
      .toBe(capacity);
    await expect
      .poll(async () => {
        const layout = await grid.evaluate((element) => ({
          width: element.clientWidth,
          cards: Array.from(
            element.children,
            (child) => child.getBoundingClientRect().width,
          ),
        }));
        const expected = (layout.width - (capacity - 1) * 16) / capacity;
        return (
          layout.width > 0 &&
          layout.cards.length === count &&
          layout.cards.every((width) => Math.abs(width - expected) < 0.5)
        );
      })
      .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
}

for (const count of [1, 2, 3, 4]) {
  test(`${count} cards share fixed collection columns across Data and Knowledge`, async ({
    page,
  }) => {
    const timestamp = '2026-11-15T12:00:00Z';
    const items = Array.from({ length: count }, (_, index) => ({
      id: `resource-${index}`,
      projectId: 'project',
      name: `Resource ${index}`,
      title: `Resource ${index}`,
      description: 'Description',
      createdAt: timestamp,
      updatedAt: timestamp,
    }));
    await page.route('**/api/v1/projects', (route) =>
      route.fulfill({
        json: items.map((item) => ({ ...item, laboratories: [] })),
      }),
    );
    await page.route('**/api/v1/datasets', (route) =>
      route.fulfill({ json: [] }),
    );
    const collections: Record<string, unknown[]> = {
      connectors: items.map((item) => ({
        ...item,
        kind: 'sqlite',
        configuration: { path: 'source.db' },
        configuredSecrets: [],
      })),
      datascripts: items.map((item) => ({
        ...item,
        revision: 1,
        lastStartedAt: null,
        outputDatasetId: null,
      })),
      datasets: items.map((item) => ({
        ...item,
        origin: 'etl',
        source: { etlId: 'etl' },
        currentVersion: null,
        currentVersionId: null,
        operation: null,
      })),
      etls: items.map((item) => ({
        ...item,
        definition: { version: 2, nodes: [], edges: [], output: null },
        latestDatasetId: null,
      })),
      dashboards: items.map((item) => ({
        ...item,
        datasetIds: [],
        pageCount: 1,
      })),
      documents: items,
      diagrams: items,
      'python-notebooks': items,
      files: items.map((item) => ({ ...item, size: 20 })),
    };
    await page.route('**/api/v1/projects/resource-0/*', (route) =>
      route.fulfill({
        json: collections[route.request().url().split('/').at(-1)!] || [],
      }),
    );
    await page.goto('/');
    await checkGrid(page, count);
    await page.locator('.project-card').first().click();
    for (const name of [
      /^Connessioni/,
      /^Datascript/,
      /^Dataset/,
      /^ETL/,
      /^Dashboard/,
    ]) {
      await page.getByRole('tab', { name }).click();
      await checkGrid(page, count);
    }
    await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
    for (const name of ['Files', 'Docs', 'Schema', 'Notebook']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await checkGrid(page, count);
      if (name === 'Files')
        await expect(
          page
            .locator('.knowledge-collection-toolbar')
            .getByRole('button', { name: 'Upload' }),
        ).toBeVisible();
    }
  });
}
