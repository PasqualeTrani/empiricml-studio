import { environmentReady } from './datascriptFixture';
import { verifyEtlToolbar } from './etlToolbar';
import { expect, test, type Page } from './test';
import { addFeature, addModel, launch } from './canvasActions';

async function addExtract(page: Page, label: string, datasetId: string) {
  const add = page.getByRole('button', {
    name: 'Aggiungi Estrai',
    exact: true,
  });
  await add.focus();
  await page.keyboard.press(label === 'Orders' ? 'Enter' : 'Space');
  const dialog = page.getByRole('dialog', { name: 'Estrai' });
  await dialog.getByLabel('Etichetta nodo').fill(label);
  await dialog
    .getByRole('combobox', { name: 'Dataset', exact: true })
    .selectOption(datasetId);
  await dialog.getByRole('button', { name: 'Conferma', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
async function addSort(page: Page, label: string) {
  await page
    .getByRole('button', { name: 'Aggiungi Ordina righe', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Ordina righe' });
  await dialog.getByLabel('Etichetta nodo').fill(label);
  await dialog
    .getByRole('button', { name: 'Aggiungi colonna', exact: true })
    .click();
  await dialog
    .getByRole('combobox', { name: 'Colonna 1', exact: true })
    .click();
  await dialog.getByRole('option', { name: 'id', exact: true }).click();
  await dialog.getByRole('button', { name: 'Conferma', exact: true }).click();
}

async function verifyReorder(page: Page) {
  await addSort(page, 'First sort');
  await expect(page.getByRole('button', { name: 'Esegui ETL' })).toBeEnabled({
    timeout: 40000,
  });
  await addSort(page, 'Second sort');
  await expect(page.getByRole('button', { name: 'Esegui ETL' })).toBeEnabled({
    timeout: 40000,
  });
  const first = page
    .locator('.etl-diagram-node')
    .filter({ hasText: /^First sort$/ });
  const second = page
    .locator('.etl-diagram-node')
    .filter({ hasText: /^Second sort$/ });
  await first.hover();
  const start = await first.boundingBox();
  const target = await second.boundingBox();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    target!.x + target!.width / 2,
    target!.y + target!.height / 2,
    { steps: 12 },
  );
  await expect
    .poll(async () => (await second.boundingBox())!.x)
    .toBeLessThan(target!.x - 20);
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        (await first.boundingBox())!.x > (await second.boundingBox())!.x,
    )
    .toBe(true);
  await first.focus();
  await first.press('Alt+ArrowLeft');
  await expect
    .poll(
      async () =>
        (await first.boundingBox())!.x < (await second.boundingBox())!.x,
    )
    .toBe(true);
  await second.focus();
  await page.getByRole('button', { name: 'Anteprima', exact: true }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Anteprima dati (Second sort)',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Anteprima ETL' }).locator('tbody tr'),
  ).toHaveCount(5, { timeout: 40000 });
  await first.focus();
  await first.press('Delete');
  await expect(first).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Esegui ETL' })).toBeEnabled({
    timeout: 40000,
  });
  await second.focus();
  await second.press('Backspace');
  await expect(second).toHaveCount(0);
  const source = page
    .locator('.etl-diagram-node')
    .filter({ hasText: /^Orders$/ });
  await source.focus();
  await source.press('Delete');
  const cascade = page.getByRole('dialog', { name: 'Elimina nodi dipendenti' });
  await expect(cascade.getByRole('listitem')).toHaveText(['Orders', 'Join']);
  await cascade.getByRole('button', { name: 'Annulla' }).click();
  await expect(page.locator('.etl-diagram-node')).toHaveCount(3);
}

async function run(page: Page) {
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith('/runs') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Esegui ETL', exact: true }).click();
  const response = await submitted;
  expect(response.status(), await response.text()).toBe(202);
  const job = await response.json();
  await expect
    .poll(
      async () =>
        (
          await page.request
            .get(`/api/v1/jobs/${job.id}`)
            .then((response) => response.json())
        ).status,
      { timeout: 40000 },
    )
    .toBe('completed');
  return (
    await page.request
      .get(`/api/v1/jobs/${job.id}`)
      .then((response) => response.json())
  ).result;
}

async function expectGraphFits(page: Page) {
  await expect
    .poll(() =>
      page.locator('.etl-diagram').evaluate((container) => {
        const bounds = container.getBoundingClientRect();
        const nodes = [...container.querySelectorAll('.react-flow__node')];
        return (
          nodes.length === 3 &&
          nodes.every((node) => {
            const rectangle = node.getBoundingClientRect();
            return (
              rectangle.left >= bounds.left &&
              rectangle.right <= bounds.right &&
              rectangle.top >= bounds.top &&
              rectangle.bottom <= bounds.bottom
            );
          })
        );
      }),
    )
    .toBe(true);
}

test('visual connector, multi-source ETL, preview, immutable laboratory and rerun', async ({
  page,
}, info) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(15000);
  page.on('dialog', (dialog) => dialog.accept());
  let projectId = '';
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  const csv =
    'id,x,y\n' +
    Array.from({ length: 40 }, (_, i) => `${i},${i + 1},${2 * i + 1}`).join(
      '\n',
    );
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Nuovo progetto', exact: true })
    .click();
  await page.getByLabel('Nome del Progetto').fill('Visual ETL verification');
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/projects') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /Crea progetto/i }).click();
  projectId = (await (await created).json()).id;
  try {
    const upload = await page.request.post(
      `/api/v1/projects/${projectId}/files/upload`,
      {
        multipart: {
          file: {
            name: 'orders.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(csv),
          },
        },
      },
    );
    expect(upload.status()).toBe(201);
    const file = await upload.json();
    await page.getByRole('button', { name: /^Dataset/ }).click();
    await page.getByRole('button', { name: 'Nuovo Dataset' }).click();
    const datasetDialog = page.getByRole('dialog', {
      name: 'Nuovo Dataset',
    });
    await datasetDialog
      .getByLabel('Nome', { exact: true })
      .fill('Orders dataset');
    await datasetDialog.getByLabel('Modalità').selectOption('file');
    const generated = page.waitForResponse((response) =>
      response.url().endsWith('/datascript-template'),
    );
    await datasetDialog.getByLabel('File del progetto').selectOption(file.id);
    await generated;
    await expect(
      datasetDialog.getByRole('textbox', { name: 'Codice Python' }),
    ).toContainText('read_project_file');
    await environmentReady(page.request, projectId);
    const savedScript = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${projectId}/datasets`) &&
        response.request().method() === 'POST',
    );
    await datasetDialog.getByRole('button', { name: 'Crea Dataset' }).click();
    const savedResponse = await savedScript;
    expect(savedResponse.status()).toBe(201);
    const { producer: script } = await savedResponse.json();
    await expect(datasetDialog).toHaveCount(0);
    const sourceRow = page.getByRole('row', {
      name: 'Orders dataset',
      exact: true,
    });
    await expect(sourceRow.getByRole('status')).toHaveCount(0, {
      timeout: 180000,
    });
    await expect(sourceRow.getByRole('alert')).toHaveCount(0);
    await page
      .getByRole('row', { name: 'Orders dataset', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Modifica', exact: true }).click();
    await page
      .getByLabel('Editor Datascript')
      .getByRole('button', { name: 'Esegui', exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (
            await (
              await page.request.get(`/api/v1/datascripts/${script.id}/runs`)
            ).json()
          ).filter((r: { status: string }) => r.status === 'completed').length,
        { timeout: 120000 },
      )
      .toBe(2);
    const dataset = (
      await (
        await page.request.get(`/api/v1/projects/${projectId}/datasets`)
      ).json()
    )[0];
    await page
      .getByLabel('Editor Datascript')
      .getByRole('button', { name: 'Chiudi', exact: true })
      .click();
    await page.getByRole('button', { name: /^Dataset/ }).click();
    await expect(
      page.getByRole('button', { name: 'Nuovo Dataset' }),
    ).toHaveCount(1);
    await expect(
      page.getByRole('row', { name: 'Orders dataset', exact: true }),
    ).toContainText('Datascript');
    await page
      .locator('.resource-table:visible tbody tr')
      .filter({ hasText: 'Orders dataset' })
      .click();
    const browser = page.getByRole('dialog', { name: 'Dataset', exact: true });
    await expect(browser.getByRole('tab')).toHaveCount(0);
    const datasetFile = browser.getByText('data.parquet', { exact: true });
    await datasetFile.click();
    await expect(
      page.getByRole('dialog', { name: 'Anteprima dati', exact: true }),
    ).toHaveCount(0);
    await datasetFile.click({ button: 'right' });
    await page
      .getByRole('menuitem', { name: 'Anteprima dati', exact: true })
      .click();
    const previewDialog = page.getByRole('dialog', {
      name: 'Anteprima dati',
      exact: true,
    });
    await expect(
      previewDialog.getByRole('table', { name: 'Anteprima dati' }),
    ).toBeVisible();
    await previewDialog
      .getByRole('button', { name: 'Chiudi finestra' })
      .click();
    await expect(previewDialog).toHaveCount(0);
    await expect(datasetFile).toBeVisible();
    await browser.getByRole('button', { name: 'Chiudi finestra' }).click();

    await page.setViewportSize({ width: 1000, height: 844 });
    await expect(previewDialog).toHaveCount(0);
    await expect(
      page.getByRole('table', { name: 'Dataset', exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath('datasets-dark-1000.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: /^ETL/ }).click();
    await page.getByRole('button', { name: 'Nuovo ETL' }).click();
    await page.getByLabel('Nome ETL').fill('Joined sales');
    await page
      .getByText('Dataset prodotto: partizioni e schedulazione', {
        exact: true,
      })
      .click();
    await page
      .getByRole('combobox', { name: 'Partizionamento', exact: true })
      .selectOption('version');
    await page
      .getByText('Dataset prodotto: partizioni e schedulazione', {
        exact: true,
      })
      .click();
    await expect(page.getByLabel('Uscita Parquet')).toHaveCount(0);
    await expect(page.getByLabel('Nodo selezionato')).toHaveCount(0);
    await expect(page.locator('.react-flow__attribution')).toHaveCount(0);
    await expect(page.locator('.etl-node-panel')).toHaveCount(0);
    await verifyEtlToolbar(page, page.locator('.etl-workspace'));
    await page
      .getByRole('button', { name: 'Aggiungi Append', exact: true })
      .dragTo(page.locator('.etl-diagram'), {
        targetPosition: { x: 160, y: 80 },
      });
    await expect(page.getByRole('alert')).toHaveText(
      'Aggiungi prima un dataset tramite Estrai',
    );
    await page.getByRole('button', { name: 'Chiudi', exact: true }).click();
    await expect(page.locator('.etl-diagram-node')).toHaveCount(0);
    await addExtract(page, 'Orders', dataset.id);
    await addExtract(page, 'Additional values', dataset.id);
    await expect(
      page.getByRole('button', { name: 'Anteprima', exact: true }),
    ).toBeEnabled({ timeout: 40000 });

    await page
      .getByRole('button', { name: 'Aggiungi Join', exact: true })
      .click();
    const joinCard = page
      .locator('.etl-diagram-node')
      .filter({ hasText: /^Join$/ });
    const inputs = page.getByRole('dialog', { name: 'Unisci dataflow' });
    await expect(inputs.getByLabel('Ingresso sinistro')).toContainText(
      'Orders',
    );
    await inputs.getByRole('button', { name: 'Conferma', exact: true }).click();
    const joinDialog = page.getByRole('dialog', { name: 'Join' });
    await expect(joinDialog.getByLabel('Etichetta nodo')).toBeVisible();
    await expect(joinDialog).not.toContainText('ID:');
    await expect(joinDialog.getByText('Suffisso omonime')).toHaveCount(0);
    await expect(joinDialog.getByText('Cardinalità attesa')).toHaveCount(0);
    await page.setViewportSize({ width: 1000, height: 520 });
    for (const key of ['Chiavi sinistre', 'Chiavi destre']) {
      const field = joinDialog
        .locator('.etl-field')
        .filter({ has: page.getByText(key, { exact: true }) });
      await field.getByRole('button', { name: 'Aggiungi colonna' }).click();
      await field
        .getByRole('combobox', { name: 'Colonna 1', exact: true })
        .click();
      const search = field.getByRole('searchbox');
      await expect(search).toBeFocused();
      await search.fill('no matches');
      await expect(field.getByRole('status')).toHaveText(
        'Nessuna colonna trovata.',
      );
      await search.press('Escape');
      await expect(joinDialog).toBeVisible();
      const picker = field.getByRole('combobox', {
        name: 'Colonna 1',
        exact: true,
      });
      await expect(picker).toBeFocused();
      await picker.press('ArrowDown');
      await search.fill('id');
      await expect(
        field.getByRole('option', { name: 'id', exact: true }),
      ).toBeVisible();
      await search.press('ArrowDown');
      await search.press('Enter');
      await expect(picker).toHaveText('id');
      await expect(joinDialog).toBeVisible();
      await picker.click();
      await search.press('Tab');
      await expect(search).toHaveCount(0);
      await expect(
        joinDialog.getByRole('button', { name: 'Conferma' }),
      ).toBeInViewport();
    }
    await joinDialog
      .getByRole('button', { name: 'Conferma', exact: true })
      .click();
    await expect(joinDialog).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expectGraphFits(page);
    await expect(page.locator('.etl-diagram-node .etl-handle')).toHaveCount(12);
    await expect(page.locator('.etl-handle').first()).toHaveCSS('opacity', '0');
    await expect(
      page.getByRole('switch', { name: 'Disposizione verticale' }),
    ).toHaveCount(0);
    await expect(async () => {
      await joinCard.hover();
      await expect(
        page.getByRole('tooltip', { name: 'Dettagli Join' }),
      ).toContainText('Output finale');
    }).toPass();
    const tooltip = page.getByRole('tooltip', { name: 'Dettagli Join' });
    // Focus keeps the tooltip open while viewport fitting finishes after resize.
    await joinCard.focus();
    await expect(tooltip).toBeVisible();
    const bounds = await page.locator('.etl-diagram').boundingBox();
    const popup = await tooltip.boundingBox();
    expect(popup!.x).toBeGreaterThanOrEqual(bounds!.x);
    expect(popup!.x + popup!.width).toBeLessThanOrEqual(
      bounds!.x + bounds!.width,
    );
    let releasePreview!: () => void;
    const heldPreview = new Promise<void>((resolve) => {
      releasePreview = resolve;
    });
    await page.route('**/etls/*/previews', async (route) => {
      await heldPreview;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Anteprima', exact: true }).click();
    await expect(page.getByText('Caricamento dati in corso…')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Anteprima dati/ }),
    ).toBeInViewport();
    releasePreview();
    await expect(
      page.getByRole('table', { name: 'Anteprima ETL' }).locator('tbody tr'),
    ).toHaveCount(5, { timeout: 40000 });
    await expect(page.locator('.react-flow__edge')).toHaveCount(2);
    await expectGraphFits(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath('etl-dark.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1000, height: 900 });
    await verifyEtlToolbar(page, page.locator('.etl-workspace'));
    const toolbarRows = await page
      .locator('.etl-catalog-button')
      .evaluateAll(
        (buttons) =>
          new Set(buttons.map((button) => button.getBoundingClientRect().top))
            .size,
      );
    expect(toolbarRows).toBeGreaterThan(1);
    await expectGraphFits(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(
      page.getByRole('button', { name: 'Esegui ETL' }),
    ).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(1001);
    await page.screenshot({
      path: info.outputPath('etl-1000.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await verifyReorder(page);
    const first = await run(page);
    await expect(page.getByRole('dialog', { name: 'Editor ETL' })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole('button', { name: 'ETL', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: /^Dataset/ }).click();
    await expect(
      page.getByRole('row', { name: 'Joined sales', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('row', { name: 'Joined sales', exact: true }),
    ).toContainText('ETL');
    await expect(page.locator('.resource-table:visible tbody tr')).toHaveCount(
      2,
    );

    await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
    await page
      .getByRole('button', { name: 'Nuovo laboratorio', exact: true })
      .click();
    await page.getByLabel('Nome laboratorio').fill('Pinned ETL laboratory');
    await page
      .getByRole('combobox', { name: 'Dataset', exact: true })
      .selectOption(first.id);
    await page.getByLabel('Target', { exact: true }).selectOption('y');
    await page
      .getByLabel('Problema', { exact: true })
      .selectOption('regression');
    await page.getByLabel('Fold', { exact: true }).fill('2');
    await page.getByLabel('RMSE', { exact: true }).check();
    const labResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/laboratories') &&
        response.request().method() === 'POST',
    );
    await page
      .getByRole('button', { name: 'Crea Laboratorio', exact: true })
      .click();
    const lab = await (await labResponse).json();
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .click();
    await addFeature(page, 'x');
    await addModel(page, 'XGBoost', '3');
    await launch(page);
    await expect
      .poll(
        async () =>
          (
            await page.request
              .get(`/api/v1/laboratories/${lab.id}/experiments`)
              .then((response) => response.json())
          )[0]?.status,
        { timeout: 40000 },
      )
      .toBe('completed');
    await page
      .getByRole('button', { name: 'Visual ETL verification', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Connessioni', exact: true })
      .click();
    await page.getByRole('button', { name: /^ETL/ }).click();
    await page
      .locator('.resource-table:visible tbody tr')
      .filter({ hasText: 'Joined sales' })
      .click();
    const second = await run(page);
    expect(second.id).not.toBe(first.id);
    expect(
      (
        await page.request
          .get(`/api/v1/laboratories/${lab.id}`)
          .then((response) => response.json())
      ).datasetId,
    ).toBe(first.id);
    expect(
      (
        await page.request.get(`/api/v1/datasets/${first.id}/download`)
      ).status(),
    ).toBe(200);
  } catch (error) {
    await page.screenshot({
      path: info.outputPath('etl-failure.png'),
      fullPage: true,
    });
    throw error;
  } finally {
    await page.close();
    await expect
      .poll(
        async () =>
          (await page.request.delete(`/api/v1/records/${projectId}`)).status(),
        { timeout: 40000 },
      )
      .toBe(204);
  }
});
