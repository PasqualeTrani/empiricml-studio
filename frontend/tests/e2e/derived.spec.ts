import { expect, test } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';
import { closeCatalog, confirmCanvas } from './canvasActions';
import { Experiment } from '../../src/types/empiric';

for (const width of [390, 1440]) {
  test(`creates an independent experiment from a completed row at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { project, dataset, lab } = await laboratory(page);
    try {
      const submitted = await page.request
        .post(`/api/v1/laboratories/${lab.id}/experiments`, {
          data: {
            name: 'Source tree',
            description: 'Preserved description',
            modelAlgorithm: 'DecisionTree',
            features: ['x'],
            hyperparameters: { max_depth: 2 },
            targetTransform: 'Log1pTarget',
            classificationThreshold: 0.7,
          },
        })
        .then((r) => r.json());
      const getSource = () =>
        page.request.get(`/api/v1/jobs/${submitted.id}`).then((r) => r.json());
      await expect
        .poll(async () => (await getSource()).status)
        .toBe('completed');
      const source = await getSource();
      await page.goto('/');
      await page
        .locator('.project-card')
        .filter({ hasText: `${project.name}` })
        .getByRole('button', { name: 'Visualizza dettagli' })
        .click();
      await page
        .locator('.laboratory-card')
        .filter({ hasText: `${lab.name}` })
        .getByRole('button', { name: 'Visualizza dettagli' })
        .click();
      const checkbox = page.getByRole('checkbox', {
        name: 'Seleziona esperimento Source tree',
        exact: true,
      });
      await checkbox.focus();
      await checkbox.press('Space');
      await expect(checkbox).toBeChecked();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('switch', { name: 'Vista Compatta' }).click();
      await expect(checkbox).toBeChecked();
      await checkbox.uncheck();
      await expect(
        page.getByRole('button', { name: 'Crea da selezionato' }),
      ).toBeDisabled();
      await checkbox.check();
      await page.getByRole('button', { name: 'Crea da selezionato' }).click();
      await expect(
        page.getByRole('textbox', { name: 'Nome esperimento', exact: true }),
      ).toHaveValue('Source tree · Copia');
      await expect(
        page.getByRole('textbox', { name: 'Descrizione', exact: true }),
      ).toHaveValue(source.configuration.description);
      await expect(
        page.getByText('Anteprima pronta', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      await closeCatalog(page);
      await page
        .getByRole('region', { name: 'Algoritmi', exact: true })
        .getByRole('button', { name: 'Modifica' })
        .click();
      await expect(page.getByLabel('max_depth', { exact: true })).toHaveValue(
        '2',
      );
      await page.getByLabel('max_depth', { exact: true }).fill('3');
      await confirmCanvas(page);
      await page.screenshot({
        path: info.outputPath('prefilled-copy.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
      const jobs = () =>
        page.request
          .get(`/api/v1/laboratories/${lab.id}/experiments`)
          .then((r) => r.json()) as Promise<Experiment[]>;
      await expect
        .poll(
          async () =>
            (await jobs()).filter((e) => e.status === 'completed').length,
        )
        .toBe(2);
      await expect(
        page.getByRole('row', {
          name: 'Dettagli esperimento Source tree · Copia',
          exact: true,
        }),
      ).toBeVisible();
      const copy = (await jobs()).find((e) => e.id !== source.id)!;
      expect(copy.configuration).toMatchObject({
        ...source.configuration,
        name: 'Source tree · Copia',
        hyperparameters: { max_depth: 3 },
        earlyStopping: false,
        classificationThreshold: 0.5,
      });
      expect(copy.labId).toBe(source.labId);
      expect(copy.result?.details.rows.length).toBeGreaterThan(0);
      expect(await getSource()).toEqual(source);
      await expect(checkbox).toBeChecked();
      await page.getByRole('button', { name: 'Nuovo Esperimento' }).click();
      await expect(
        page.getByRole('textbox', { name: 'Nome esperimento', exact: true }),
      ).toHaveValue('');
      await expect(
        page
          .getByRole('region', { name: 'Algoritmi', exact: true })
          .getByRole('button', { name: 'Modifica' }),
      ).toHaveCount(0);
      await page.getByRole('button', { name: 'Torna al laboratorio' }).click();
      expect(await jobs()).toHaveLength(2);
    } finally {
      await removeLaboratory(page, project.id, dataset.id);
    }
  });
}
