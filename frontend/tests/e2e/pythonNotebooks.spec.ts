import { expect, test, type Page } from './test';
import { projectDataset } from './datasetFixture';

test('native Jupyter executes Dataset analysis, saves timers and opens the project environment', async ({
  page,
}) => {
  test.setTimeout(360000);
  page.setDefaultTimeout(15000);
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
  await authorizeCodespacesOrigins(page);
  const response = await page.request.post('/api/v1/projects', {
    data: { name: `Python EDA ${Date.now()}` },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    const original = await projectDataset(
      page,
      project.id,
      'Observations',
      'value\n1\n2\n3\n',
    );
    const [dataset] = await (
      await page.request.get(`/api/v1/projects/${project.id}/datasets`)
    ).json();
    const script = await (
      await page.request.get(
        `/api/v1/datascripts/${dataset.source.datascriptId}`,
      )
    ).json();
    const edited = await page.request.put(`/api/v1/datascripts/${script.id}`, {
      data: {
        name: script.name,
        description: script.description,
        connections: script.connections,
        files: {},
        mode: 'code',
        source: {},
        lastTemplate: script.lastTemplate,
        revision: script.revision,
        code: 'import polars as pl\n\ndef main():\n    return pl.DataFrame(schema={"value": pl.Int64})\n',
      },
    });
    expect(edited.status()).toBe(200);
    const refresh = await page.request.post(
      `/api/v1/datascripts/${script.id}/runs`,
      { data: { revision: (await edited.json()).revision } },
    );
    expect(refresh.status()).toBe(202);
    await expect
      .poll(
        async () =>
          (
            await (
              await page.request.get(`/api/v1/project-datasets/${dataset.id}`)
            ).json()
          ).operation.status,
        { timeout: 40000 },
      )
      .toBe('completed');
    const empty = (
      await (
        await page.request.get(`/api/v1/project-datasets/${dataset.id}`)
      ).json()
    ).currentVersion;
    expect(empty.rows).toBe(0);
    await expect
      .poll(
        async () => {
          const state = await (
            await page.request.get(
              `/api/v1/projects/${project.id}/python-environment`,
            )
          ).json();
          if (state.operation.status === 'failed')
            throw new Error(state.operation.error);
          return Boolean(state.activeVersion);
        },
        { timeout: 240000, intervals: [1000] },
      )
      .toBe(true);
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: 'Docs', exact: true }).click();
    await page.getByRole('button', { name: 'Notebook', exact: true }).click();
    await page
      .getByRole('button', { name: 'Nuovo notebook', exact: true })
      .click();
    const editor = page.frameLocator('iframe[title="Jupyter Notebook"]');
    await expect(
      editor.getByText(`Python · ${project.name}`, { exact: true }),
    ).toBeVisible({ timeout: 60000 });
    await expect(
      editor.locator('.jp-Notebook-ExecutionIndicator'),
    ).toHaveAttribute('data-status', 'idle', { timeout: 60000 });
    await editor.locator('.cm-content').first().click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('m');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('# EDA notes');
    await page.keyboard.press('Control+Enter');
    await expect(
      editor.getByRole('heading', { name: 'EDA notes' }),
    ).toBeVisible();
    await editor.getByRole('button', { name: 'Dataset', exact: true }).click();
    const readMode = editor.getByRole('combobox', {
      name: 'Lettura Observations',
    });
    await expect(readMode).toHaveValue('latest');
    await readMode.selectOption('all');
    await editor
      .getByRole('button', { name: 'Observations', exact: true })
      .click();
    const insertedCell = editor.locator('.jp-CodeCell .cm-content').last();
    await expect(insertedCell).toContainText('scan_dataset');
    await expect(insertedCell).toContainText('notebook-');
    await expect(editor.locator('.studio-datasets select')).toHaveCount(1);
    await insertedCell.click();
    await insertedCell.press('Control+Enter');
    await expect(editor.locator('.studio-cell-timer').last()).toContainText(
      'Conclusa',
      { timeout: 30000 },
    );
    await editor.locator('.cm-content').last().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('\ndf.');
    await page.keyboard.press('Tab');
    await expect(editor.locator('.jp-Completer')).toBeVisible({
      timeout: 30000,
    });
    await page.keyboard.press('Escape');
    for (let index = 0; index < 3; index++)
      await page.keyboard.press('Backspace');
    await page.keyboard.insertText(`
from studio_data import scan_dataset, load_dataset, dataset_path
import polars as pl
assert isinstance(df, pl.LazyFrame)
assert load_dataset("${dataset.id}", "${original.id}", format="pandas")["value"].sum() == 6
assert scan_dataset("${dataset.id}", "${original.id}").collect().height == 3
assert load_dataset("${dataset.id}", "${empty.id}").is_empty()
try:
    load_dataset("missing-dataset", "${original.id}")
except ValueError:
    pass
else:
    raise AssertionError("Missing Dataset did not fail")
try:
    open(dataset_path("${dataset.id}", "${original.id}"), "wb")
except OSError:
    pass
else:
    raise AssertionError("Dataset is writable")
print(load_dataset("${dataset.id}", "${original.id}")["value"].sum())`);
    await page.keyboard.press('Control+Enter');
    await expect(editor.locator('.jp-OutputArea-output')).toContainText('6', {
      timeout: 30000,
    });
    const environmentButton = editor.getByText(`Python · ${project.name}`, {
      exact: true,
    });
    // Native Jupyter moves toolbar actions into overflow beside the Dataset panel.
    if (!(await environmentButton.isVisible()))
      await editor
        .getByRole('button', { name: 'More commands', exact: true })
        .click();
    await environmentButton.click();
    const environment = page.getByRole('dialog', {
      name: 'Ambiente del progetto',
    });
    await expect(environment).toBeVisible();
    await expect(environment.getByText(/empiricml\s+0\.2\.3/i)).toBeVisible();
    await environment.getByRole('button', { name: 'Chiudi' }).click();
    await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
    await expect(
      page.getByRole('region', { name: 'Editor Notebook Python' }),
    ).toHaveCount(0, { timeout: 30000 });
    const notebooks = await (
      await page.request.get(`/api/v1/projects/${project.id}/python-notebooks`)
    ).json();
    const saved = await (
      await page.request.get(
        `/api/v1/python-notebooks/${notebooks[0].id}/export`,
      )
    ).json();
    expect(JSON.stringify(saved)).toContain('studio_data');
    expect(saved.cells.at(-1).metadata.studio_execution.status).toBe('ok');
    expect(
      saved.cells.at(-1).metadata.studio_execution.duration,
    ).toBeGreaterThan(0);
    expect(
      saved.cells.some((cell: { outputs?: unknown[] }) => cell.outputs?.length),
    ).toBe(true);
    await page
      .getByRole('button', { name: 'Connessioni', exact: true })
      .click();
    await page.getByRole('button', { name: /Dashboard/ }).click();
    await expect(
      page.getByRole('button', { name: 'Nuova dashboard' }),
    ).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Nuovo ETL' })).toHaveCount(
      0,
    );
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});

async function authorizeCodespacesOrigins(page: Page) {
  const base = process.env.E2E_BASE_URL || '';
  if (!base.endsWith('.app.github.dev')) return;
  const notebook = new URL(base);
  notebook.hostname = notebook.hostname.replace(
    /-\d+\.app\.github\.dev$/,
    '-3003.app.github.dev',
  );
  for (const url of [base, notebook.origin + '/access']) {
    await page.goto(url);
    const warning = page.getByRole('heading', {
      name: "You are about to access a development port served by someone's codespace",
    });
    if (await warning.isVisible()) {
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect(warning).toHaveCount(0);
    }
    if (url.endsWith('/access'))
      await expect(page.getByText(/Accesso Notebook pronto/)).toBeVisible();
  }
}
