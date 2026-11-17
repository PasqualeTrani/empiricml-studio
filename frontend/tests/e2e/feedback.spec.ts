import { expect, test } from './test';
import { referenceFixture, referenceProject } from './referenceFixture';
import { addFeature, addModel } from './canvasActions';

test('accepted rows appear before polling, preserve identity and provide accessible action feedback', async ({
  page,
}) => {
  const project = structuredClone(referenceProject);
  const lab = project.laboratories[0];
  const completed = {
    ...lab.experiments[0],
    id: 'accepted',
    name: 'Immediate experiment',
    description: 'Accepted description',
    nativeExperimentId: 47,
  };
  lab.experiments = [];
  lab.results.rows = [];
  await referenceFixture(page, project);
  await page.route('**/experiment-batches', (route) =>
    route.fulfill({
      status: 202,
      json: {
        batchId: 'batch',
        experiments: [
          {
            ...completed,
            status: 'queued',
            nativeExperimentId: null,
            result: null,
          },
        ],
      },
    }),
  );
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
  await page
    .locator('table[aria-label=Laboratori] tbody tr')
    .filter({ hasText: lab.name })
    .click();
  const actions = [
    'Usa come Bozza',
    'Importanza Features',
    'Selezione Automatica Features',
  ];
  for (const name of actions)
    await expect(
      page.getByRole('button', { name, exact: true }),
    ).toBeDisabled();
  const testSet = page.getByRole('button', { name: 'Aggiungi test set' });
  await expect(testSet).toHaveCSS('color', 'rgb(241, 210, 191)');
  await expect(testSet).toHaveCSS('background-color', 'rgb(22, 33, 61)');
  const newExperiment = page.getByRole('button', {
    name: 'Nuovo Esperimento',
    exact: true,
  });
  await newExperiment.hover();
  await expect(newExperiment.locator('svg')).toHaveCSS(
    'transform',
    'matrix(0, 1, -1, 0, 0, 0)',
  );
  await newExperiment.click();
  await addFeature(page, 'home_rate_win_overall');
  await addModel(page, 'CatBoost');
  await page
    .getByRole('button', { name: 'Lancia Esperimento', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'Editor esperimento' }),
  ).toHaveCount(0);
  const row = page.getByRole('row').filter({ hasText: 'Immediate experiment' });
  await expect(row).toContainText('Accepted description');
  await expect(row.getByRole('img', { name: 'In coda' })).toBeVisible();
  await expect(row.locator('td').nth(1)).toBeEmpty();
  await row.evaluate((element) =>
    element.setAttribute('data-identity', 'retained'),
  );
  await row.click();
  await expect(
    page.getByRole('region', { name: 'Dettagli esperimento' }),
  ).toHaveCount(0);
  await page.route('**/api/v1/projects', (route) =>
    route.fulfill({
      json: [
        {
          ...project,
          laboratories: [
            {
              ...lab,
              experiments: [
                {
                  ...completed,
                  status: 'running',
                  nativeExperimentId: null,
                  result: null,
                },
              ],
            },
          ],
        },
      ],
    }),
  );
  await expect(row.getByRole('img', { name: 'In esecuzione' })).toBeVisible();
  await expect(row.locator('.status-spinner')).toHaveCSS(
    'animation-name',
    'status-spin',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(row.locator('.status-spinner')).toHaveCSS(
    'animation-name',
    'none',
  );
  await page.route('**/api/v1/projects', (route) =>
    route.fulfill({
      json: [
        {
          ...project,
          laboratories: [
            {
              ...lab,
              experiments: [completed],
              results: {
                ...lab.results,
                rows: [
                  {
                    experiment_id: 47,
                    name: completed.name,
                    description: completed.description,
                    cv_mean_score: 0.1,
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  );
  await expect(row.locator('td').nth(1)).toHaveText('47');
  await expect(row).toHaveAttribute('data-identity', 'retained');
  await expect(row).toHaveCount(1);
  await row.getByRole('checkbox').check();
  for (const name of actions) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toBeEnabled();
    await expect(button.locator('img')).toHaveJSProperty('complete', true);
    expect(
      await button
        .locator('img')
        .evaluate((image) => (image as HTMLImageElement).naturalWidth > 0),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await button.focus();
    await expect(button).toHaveCSS(
      'box-shadow',
      'rgba(181, 62, 89, 0.4) 0px 0px 14px 0px',
    );
  }
  await page.getByRole('switch', { name: 'Vista Compatta' }).click();
  for (const name of ['ID', 'Nome esperimento', 'Descrizione'])
    await expect(
      page.getByRole('dialog').getByRole('button', { name, exact: true }),
    ).toBeVisible();
});
