import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
  test(`target selection draft and external test at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.abort(),
    );
    const project = await page.request
      .post('/api/v1/projects', { data: { name: `Holdout ${width}` } })
      .then((r) => r.json());
    const upload = async (start: number) =>
      page.request
        .post('/api/v1/datasets', {
          multipart: {
            file: {
              name: `holdout-${start}.csv`,
              mimeType: 'text/csv',
              buffer: Buffer.from(
                'x,z,y\n' +
                  Array.from(
                    { length: 80 },
                    (_, i) => `${start + i},1,${2 * (start + i) + 1}`,
                  ).join('\n'),
              ),
            },
          },
        })
        .then((r) => r.json());
    const train = await upload(0);
    const holdout = await upload(80);
    try {
      const lab = await page.request
        .post(`/api/v1/projects/${project.id}/laboratories`, {
          data: {
            name: 'Holdout flow',
            datasetId: train.id,
            targetVariable: 'y',
            problem: 'regression',
            validationMethod: 'KFold',
            cvFolds: 2,
            metrics: ['RMSE'],
          },
        })
        .then((r) => r.json());
      await page.goto('/');
      await page
        .getByRole('button', {
          name: `Apri progetto: Holdout ${width}`,
          exact: true,
        })
        .click();
      await page
        .getByRole('button', {
          name: 'Apri laboratorio: Holdout flow',
          exact: true,
        })
        .click();
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await page
        .getByRole('textbox', { name: 'Nome esperimento', exact: true })
        .fill('Transformed source');
      await page
        .getByLabel('Trasformazione del target')
        .selectOption('Log1pTarget');
      await page
        .getByRole('combobox', { name: 'Modello', exact: true })
        .selectOption('DecisionTree');
      const picker = page.getByRole('group', { name: 'Feature del modello' });
      await picker.getByRole('button', { name: /Seleziona feature/ }).click();
      await page.getByRole('checkbox', { name: 'x', exact: true }).check();
      await page.getByRole('checkbox', { name: 'z', exact: true }).check();
      await page.keyboard.press('Escape');
      await page
        .getByRole('button', { name: 'Avvia esperimento', exact: true })
        .click();
      const selection = page.getByRole('region', {
        name: 'Selezione automatica delle feature',
      });
      await expect(
        selection.getByRole('option', { name: 'Transformed source' }),
      ).toBeAttached({ timeout: 60000 });
      await selection.getByLabel('Permutazioni per feature').fill('1');
      await selection.getByRole('button', { name: 'Avvia selezione' }).click();
      const use = selection.getByRole('button', { name: 'Usa queste feature' });
      await expect(use).toBeEnabled({ timeout: 60000 });
      await use.click();
      await expect(page.getByLabel('Trasformazione del target')).toHaveValue(
        'Log1pTarget',
      );
      await expect(
        page.getByRole('textbox', { name: 'Nome esperimento', exact: true }),
      ).toHaveValue('Transformed source · Feature selezionate');
      await picker.getByRole('button', { name: /Seleziona feature/ }).click();
      await expect(
        page.getByRole('checkbox', { name: 'x', exact: true }),
      ).toBeChecked();
      await expect(
        page.getByRole('checkbox', { name: 'z', exact: true }),
      ).not.toBeChecked();
      await page.keyboard.press('Escape');
      await page
        .getByRole('button', { name: 'Avvia esperimento', exact: true })
        .click();
      const attachment = page
        .getByRole('heading', { name: 'Associa test set' })
        .locator('..');
      await attachment.getByLabel('Dataset di test').selectOption(holdout.id);
      await attachment
        .getByRole('button', { name: 'Associa test set' })
        .click();
      await expect(page.getByText(/Associazione immutabile/)).toBeVisible();
      const evaluation = page.getByRole('region', {
        name: 'Valutazione finale sul test set',
      });
      await expect(
        evaluation.getByRole('option', {
          name: 'Transformed source · Feature selezionate',
          exact: true,
        }),
      ).toBeAttached({ timeout: 60000 });
      await evaluation
        .getByLabel('Esperimento completato')
        .selectOption({ label: 'Transformed source · Feature selezionate' });
      await evaluation
        .getByRole('button', { name: 'Valuta sul test set' })
        .click();
      await expect(
        evaluation.getByRole('columnheader', { name: 'Training del refit' }),
      ).toBeVisible({ timeout: 60000 });
      const before = await page.request
        .get(`/api/v1/laboratories/${lab.id}`)
        .then((r) => r.json());
      expect(before.results.rows).toHaveLength(2);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await page.request.delete(`/api/v1/records/${project.id}`);
      await page.request.delete(`/api/v1/records/${train.id}`);
      await page.request.delete(`/api/v1/records/${holdout.id}`);
    }
  });
}
