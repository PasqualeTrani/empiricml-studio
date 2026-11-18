import { expect, test } from './test';
import { referenceFixture, referenceProject } from './referenceFixture';

const columns: Record<string, string[]> = {
  Connessioni: ['Nome', 'Descrizione', 'Tipo Connettore'],
  Dataset: [
    'Nome',
    'Descrizione',
    'Sorgente',
    'Creazione (UTC)',
    'Ultimo Aggiornamento (UTC)',
    'Schedulazione',
    'Partizionato',
    'Dimensione (MB)',
  ],
  ETL: [
    'Nome',
    'Descrizione',
    'Creazione (UTC)',
    'Ultimo Aggiornamento (UTC)',
    'Schedulazione',
  ],
  Dashboard: [
    'Nome',
    'Descrizione',
    'Creazione (UTC)',
    'Ultimo Aggiornamento (UTC)',
    'Schedulazione',
  ],
  Files: ['Nome', 'Creazione (UTC)', 'Dimensione (MB)'],
  Docs: ['Nome', 'Creazione (UTC)', 'Dimensione (MB)'],
  Schema: ['Nome', 'Creazione (UTC)', 'Dimensione (MB)'],
  Notebook: ['Nome', 'Creazione (UTC)', 'Dimensione (MB)'],
  Pipeline: [
    'Nome',
    'Descrizione',
    'Dataset di Training',
    'Transformers',
    'Features',
    'Algoritmo',
    'Trasformazione Target',
    'Schedulazione',
  ],
  Laboratori: [
    'Nome',
    'Descrizione',
    'Dataset',
    'Metodo Cross-Validation',
    'Metrica',
    'Comparazione Pipelines',
    'Creazione (UTC)',
  ],
};

test('ten sidebar collections show exact sortable columns and modal return preserves the table', async ({
  page,
}, info) => {
  const project = structuredClone(referenceProject);
  project.laboratories.push({
    ...project.laboratories[0],
    id: 'second-lab',
    name: 'Second laboratory',
  });
  await referenceFixture(page, project);
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Impostazioni' }),
  ).toBeVisible();
  await page.locator('.project-card').click();
  await expect(page.getByRole('button', { name: 'Impostazioni' })).toHaveCount(
    0,
  );
  const sidebar = page.getByRole('navigation', {
    name: 'Risorse del progetto',
  });
  await expect(sidebar.getByRole('button')).toHaveCount(11);
  await page.setViewportSize({ width: 1000, height: 360 });
  for (const button of await sidebar.getByRole('button').all()) {
    const bounds = await button.boundingBox();
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(348);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(
    sidebar.getByRole('button', { name: 'Connessioni' }),
  ).toHaveAttribute('aria-current', 'page');
  for (const [name, expected] of Object.entries(columns)) {
    await sidebar.getByRole('button', { name, exact: true }).click();
    const table = page.getByRole('table', { name, exact: true });
    await expect(table).toBeVisible();
    const headers = await table.getByRole('columnheader').allTextContents();
    expect(headers.map((text) => text.replace('↑', '').trim())).toEqual(
      expected,
    );
  }
  const table = page.getByRole('table', { name: 'Laboratori', exact: true });
  await table.getByRole('button', { name: /^Nome/ }).click();
  const row = table.getByRole('row', {
    name: 'Second laboratory',
    exact: true,
  });
  await row.click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveText(['Elimina']);
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await page.setViewportSize({ width: 1000, height: 800 });
  const scroll = table.locator('..');
  const offset = await scroll.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
    return element.scrollLeft;
  });
  expect(offset).toBeGreaterThan(0);
  await row.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Second laboratory' }),
  ).toBeVisible();
  await expect(page.locator('#root')).toHaveJSProperty('inert', true);
  expect(await page.locator('table[aria-label=Laboratori]').count()).toBe(1);
  await page.getByRole('button', { name: 'Chiudi finestra' }).click();
  await expect(row).toBeFocused();
  await expect(table.getByRole('columnheader').first()).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(scroll).toHaveJSProperty('scrollLeft', offset);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: info.outputPath('project-explorer.png') });
});

test('dashboard scheduling is unavailable and right click never opens its editor', async ({
  page,
}) => {
  await referenceFixture(page);
  await page.route('**/projects/project/dashboards', (route) =>
    route.fulfill({
      json: [
        {
          id: 'dashboard',
          title: 'Overview',
          description: 'Metrics',
          projectId: 'project',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
          datasetIds: [],
          pageCount: 1,
        },
      ],
    }),
  );
  const calls: string[] = [];
  page.on('request', (request) => calls.push(request.url()));
  await page.goto('/');
  await page.locator('.project-card').click();
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  const row = page.getByRole('row', { name: 'Overview', exact: true });
  await row.click({ button: 'right' });
  const schedule = page.getByRole('menuitem', { name: /Schedula/ });
  await expect(schedule).toHaveAttribute('aria-disabled', 'true');
  await expect(schedule).toContainText('Non ancora disponibile');
  await schedule.click({ force: true });
  expect(calls.some((path) => /dashboards\/dashboard/.test(path))).toBe(false);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('dataset creation loads its form and Python styles before visiting ETL', async ({
  page,
}) => {
  await referenceFixture(page);
  await page.goto('/');
  await page.locator('.project-card').click();
  await page.getByRole('button', { name: 'Dataset', exact: true }).click();
  await page.getByRole('button', { name: 'Nuovo Dataset' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuovo Dataset' });
  for (const height of [800, 360]) {
    await page.setViewportSize({ width: 1000, height });
    const form = dialog.locator('form');
    await expect(form).toBeVisible();
    expect(
      await form.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    expect(
      await dialog
        .getByLabel('Nome', { exact: true })
        .evaluate(
          (element) => getComputedStyle(element.parentElement!).flexDirection,
        ),
    ).toBe('column');
    expect(
      await dialog
        .locator('.cm-editor')
        .evaluate((element) => getComputedStyle(element).minHeight),
    ).toBe('240px');
    expect(
      await dialog
        .getByLabel('Schedulazione UTC', { exact: true })
        .evaluate(
          (element) => getComputedStyle(element.parentElement!).flexDirection,
        ),
    ).toBe('row');
    await dialog
      .getByRole('button', { name: 'Crea Dataset' })
      .scrollIntoViewIfNeeded();
    await expect(
      dialog.getByRole('button', { name: 'Crea Dataset' }),
    ).toBeInViewport();
  }
});
