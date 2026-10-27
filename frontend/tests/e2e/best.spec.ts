import { expect, test } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';

test('Best persists, copies reset execution options, and confirmed deletion clears the medal', async ({
  page,
}) => {
  const { project, dataset, lab } = await laboratory(page);
  try {
    const response = await page.request.post(
      `/api/v1/laboratories/${lab.id}/experiments`,
      {
        data: {
          name: 'Reference result',
          features: ['x'],
          modelAlgorithm: 'LinearRegression',
        },
      },
    );
    expect(response.status()).toBe(202);
    const job = await response.json();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/v1/jobs/${job.id}`)).json())
            .status,
        { timeout: 60000 },
      )
      .toBe('completed');
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page
      .getByRole('tab', { name: 'Machine Learning', exact: true })
      .click();
    await page
      .locator('.laboratory-card')
      .filter({ hasText: lab.name })
      .click();
    await page
      .getByRole('checkbox', {
        name: 'Seleziona esperimento Reference result',
        exact: true,
      })
      .check();
    await page.getByRole('button', { name: 'Best', exact: true }).click();
    await expect(
      page.getByRole('img', { name: 'Best', exact: true }),
    ).toBeVisible();
    await page.getByRole('switch', { name: 'Vista Compatta' }).click();
    await expect(
      page.getByRole('img', { name: 'Best', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Usa come Bozza', exact: true })
      .click();
    const early = page.getByRole('checkbox', {
      name: 'Early Stopping',
      exact: true,
    });
    const auto = page.getByRole('checkbox', {
      name: 'Aggiornamento Automatico Best Esperimento',
    });
    await expect(early).not.toBeChecked();
    await expect(auto).not.toBeChecked();
    await early.check();
    await auto.check();
    await page.setViewportSize({ width: 1000, height: 600 });
    await expect(
      page.getByRole('button', { name: /Lancia Esperimento/ }),
    ).toBeInViewport();
    await expect(early).toBeInViewport();
    await page
      .getByRole('button', { name: 'Torna al laboratorio', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Usa come Bozza', exact: true })
      .click();
    await expect(early).not.toBeChecked();
    await expect(auto).not.toBeChecked();
    await page
      .getByRole('button', { name: 'Torna al laboratorio', exact: true })
      .click();
    await page.getByRole('button', { name: 'Elimina', exact: true }).click();
    const confirmation = page.getByRole('dialog', {
      name: 'Elimina esperimento',
    });
    await expect(confirmation.getByRole('textbox')).toHaveCount(0);
    await confirmation
      .getByRole('button', { name: 'Elimina definitivamente' })
      .click();
    await expect(
      page.getByRole('img', { name: 'Best', exact: true }),
    ).toHaveCount(0);
    const saved = await (
      await page.request.get(`/api/v1/laboratories/${lab.id}`)
    ).json();
    expect(saved.bestExperimentId).toBeNull();
    expect(saved.bestRevision).toBe(2);
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .click();
    await expect(early).toHaveCount(0);
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});
