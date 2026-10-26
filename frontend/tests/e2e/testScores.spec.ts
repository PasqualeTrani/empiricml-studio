import { projectDataset } from './datasetFixture';
import { expect, test } from '@playwright/test';
import { addFeature, addModel, launch } from './canvasActions';
import { removeLaboratory } from './canvasLaboratory';

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`automatic test scores and compact view at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.abort(),
    );
    const request = page.request;
    const project = await request
      .post('/api/v1/projects', {
        data: { name: `Test scores ${viewport.width}` },
      })
      .then((r) => r.json());
    const csv = (start: number) =>
      'x,y\n' +
      Array.from(
        { length: 40 },
        (_, i) => `${i + start},${2 * (i + start) + 1}`,
      ).join('\n');
    const train = await projectDataset(page, project.id, 'train.csv', csv(0));
    const external = await projectDataset(
      page,
      project.id,
      'external.csv',
      csv(50),
    );
    const lab = await request
      .post(`/api/v1/projects/${project.id}/laboratories`, {
        data: {
          name: 'External validation',
          datasetId: train.id,
          targetVariable: 'y',
          problem: 'regression',
          validationMethod: 'KFold',
          cvFolds: 2,
          metrics: ['RMSE', 'MAE'],
        },
      })
      .then((r) => r.json());
    const old = await request
      .post(`/api/v1/laboratories/${lab.id}/experiments`, {
        data: {
          name: 'Before attachment',
          modelAlgorithm: 'DecisionTree',
          features: ['x'],
        },
      })
      .then((r) => r.json());
    await expect
      .poll(async () =>
        request
          .get(`/api/v1/jobs/${old.id}`)
          .then((r) => r.json())
          .then((j) => j.status),
      )
      .toBe('completed');
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: `${project.name}` })
      .click();
    await page
      .getByRole('tab', { name: 'Machine Learning', exact: true })
      .click();
    await page
      .locator('.laboratory-card')
      .filter({ hasText: 'External validation' })
      .click();

    const opener = page.getByRole('button', { name: 'Aggiungi test set' });
    await opener.focus();
    await opener.press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'Aggiungi test set' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await opener.press('Space');
    await expect(
      page.getByRole('button', { name: 'Annulla', exact: true }),
    ).toBeFocused();
    await page.getByLabel('Dataset di test').selectOption(external.id);
    await expect(page.getByLabel('Dataset di test')).not.toHaveValue('');
    const attachButton = page.getByRole('button', {
      name: 'Associa test set',
      exact: true,
    });
    await expect(attachButton).toBeEnabled();
    await attachButton.focus();
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('button', { name: 'Annulla', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(attachButton).toBeFocused();
    await attachButton.click();
    await expect(
      page.getByText('Test set: external-csv-data.parquet'),
    ).toBeVisible();
    await expect(opener).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: 'Valutazione finale sul test set' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Nuovo Esperimento' }).click();
    await addFeature(page, 'x');
    await addModel(page, 'DecisionTree');
    await page
      .getByRole('textbox', { name: 'Nome esperimento', exact: true })
      .fill('With external test');
    await launch(page);
    const current = page.getByRole('row', {
      name: 'Dettagli esperimento With external test',
    });
    await expect(current).toBeVisible();
    const compact = page.getByRole('switch', { name: 'Vista Compatta' });
    await compact.focus();
    await compact.press('Space');
    await expect(compact).toHaveAttribute('aria-checked', 'true');
    await expect(current.getByRole('cell')).toHaveCount(12);
    await expect(current.getByRole('cell').nth(1)).not.toBeEmpty();
    await expect(current.getByRole('cell').nth(2)).toHaveText(
      'With external test',
    );
    await expect(current.getByRole('cell').nth(6)).not.toBeEmpty();
    await expect(current.getByRole('cell').nth(7)).not.toBeEmpty();
    const historic = page.getByRole('row', {
      name: 'Dettagli esperimento Before attachment',
    });
    await expect(historic.getByRole('cell').nth(6)).toBeEmpty();
    await expect(historic.getByRole('cell').nth(7)).toBeEmpty();
    await page.screenshot({
      path: testInfo.outputPath('compact-test-scores.png'),
      fullPage: true,
    });
    await page.getByRole('searchbox').fill('With external');
    await expect(historic).toHaveCount(0);
    await current.focus();
    await current.press('Enter');
    await expect(
      page.getByRole('table', { name: 'Risultati dei fold' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(compact).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: project.name, exact: true }).click();
    await page
      .locator('.laboratory-card')
      .filter({ hasText: 'External validation' })
      .click();
    await expect(compact).toHaveAttribute('aria-checked', 'false');
    const saved = await request
      .get(`/api/v1/laboratories/${lab.id}`)
      .then((r) => r.json());
    expect(
      saved.experiments.find(
        (e: { name: string }) => e.name === 'With external test',
      ).result.testEvaluation.metrics,
    ).toHaveLength(2);
    await removeLaboratory(page, project.id, train.id);
  });
}
