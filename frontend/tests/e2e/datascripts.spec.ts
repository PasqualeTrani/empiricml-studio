import { expect, test } from './test';

test('Dataset integrates Python, partitions and producer deletion', async ({
  page,
  request,
}) => {
  test.setTimeout(240000);
  const project = await (
    await request.post('/api/v1/projects', {
      data: { name: `Datascript ${Date.now()}` },
    })
  ).json();
  try {
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: /^Dataset/ }).click();
    await page.getByRole('button', { name: 'Nuovo Dataset' }).click();
    const create = page.getByRole('dialog', { name: 'Nuovo Dataset' });
    await create.getByLabel('Nome', { exact: true }).fill('Daily numbers');
    await create.getByLabel('Modalità').selectOption('code');
    await create
      .getByRole('textbox', { name: 'Codice Python' })
      .fill(
        'import polars as pl\n\ndef main():\n    return pl.DataFrame({"value": [1, 2, 3]})\n',
      );
    await create
      .getByRole('combobox', { name: 'Partizionamento', exact: true })
      .selectOption('version');
    await create.getByRole('button', { name: 'Crea Dataset' }).click();
    await expect(create).toHaveCount(0);
    const pendingRow = page.getByRole('row', {
      name: 'Daily numbers',
      exact: true,
    });
    await expect(pendingRow.getByRole('status')).toBeVisible();
    await page.getByRole('button', { name: 'Files', exact: true }).click();
    await page.getByRole('button', { name: 'Dataset', exact: true }).click();
    await expect(pendingRow.getByRole('status')).toHaveCount(0, {
      timeout: 180000,
    });
    await expect(pendingRow.getByRole('alert')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /^Dataset/ }),
    ).toHaveAttribute('aria-current', 'page');
    await page.getByRole('row', { name: 'Daily numbers', exact: true }).click();
    const firstPage = page.getByRole('dialog', {
      name: 'Dataset',
      exact: true,
    });
    await expect(firstPage.getByRole('tab')).toHaveCount(2);
    await firstPage.getByText('v1', { exact: true }).click();
    await expect(
      firstPage.getByText('data.parquet', { exact: true }),
    ).toBeVisible();
    await firstPage.getByRole('tab', { name: 'Anteprima' }).click();
    await expect(
      firstPage.getByText('v1/data.parquet', { exact: false }),
    ).toBeVisible();
    await firstPage
      .getByRole('button', { name: 'Configurazione', exact: true })
      .click();
    const configuration = page.getByRole('dialog', {
      name: 'Configurazione dataset',
    });
    await expect(
      configuration.getByRole('combobox', {
        name: 'Partizionamento',
        exact: true,
      }),
    ).toBeDisabled();
    await configuration
      .getByLabel('Schedulazione UTC', { exact: true })
      .check();
    await configuration.getByLabel('Cron UTC (5 campi)').fill('0 0 1 1 *');
    await expect(
      configuration.getByText(/Prossima esecuzione:.*UTC/),
    ).toBeVisible();
    await configuration
      .getByRole('button', { name: 'Salva configurazione' })
      .click();
    await expect(configuration).toHaveCount(0);
    await expect(
      firstPage.getByText('0 0 1 1 *', { exact: true }),
    ).toBeVisible();
    await firstPage.getByRole('button', { name: 'Apri Datascript' }).click();
    const editor = page.getByLabel('Editor Datascript');
    await expect(editor.getByText(/Completato · Revisione 1/)).toBeVisible();
    const [script] = await (
      await request.get(`/api/v1/projects/${project.id}/datascripts`)
    ).json();
    const first = await (
      await request.get(`/api/v1/project-datasets/${script.outputDatasetId}`)
    ).json();
    await editor
      .getByRole('textbox', { name: 'Codice Python' })
      .fill(
        'import polars as pl\n\ndef main():\n    print("updated")\n    return pl.DataFrame({"value": [9]})\n',
      );
    await editor.getByRole('button', { name: 'Esegui', exact: true }).click();
    await expect(editor.getByText(/Completato · Revisione 2/)).toBeVisible({
      timeout: 120000,
    });
    await expect(editor.getByLabel('Log esecuzione')).toHaveText('updated');
    const current = await (
      await request.get(`/api/v1/project-datasets/${first.id}`)
    ).json();
    expect(current.currentVersion.preview).toEqual([{ value: 9 }]);
    expect(current.currentVersionId).not.toBe(first.currentVersionId);
    expect(
      (
        await (
          await request.get(`/api/v1/project-datasets/${first.id}/versions`)
        ).json()
      ).length,
    ).toBe(2);
    await editor.getByRole('button', { name: 'Chiudi', exact: true }).click();
    await page
      .getByRole('row', { name: 'Daily numbers', exact: true })
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Elimina', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Elimina definitivamente', exact: true })
      .click();
    await expect(
      page.getByRole('row', { name: 'Daily numbers', exact: true }),
    ).toHaveCount(0);
    expect(
      (await request.get(`/api/v1/datascripts/${script.id}`)).status(),
    ).toBe(404);
    expect(
      (await request.get(`/api/v1/project-datasets/${first.id}`)).status(),
    ).toBe(404);
  } finally {
    await expect
      .poll(
        async () =>
          (await request.delete(`/api/v1/records/${project.id}`)).status(),
        { timeout: 40000 },
      )
      .toBe(204);
  }
});
