import { expect, test, Page } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';
import { addCanvasItem, addStep, closeCatalog } from './canvasActions';

async function enterLaboratory(page: Page) {
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Launch browser verification' })
    .click();
  await page
    .getByRole('tab', { name: 'Machine Learning', exact: true })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: 'Launch laboratory' })
    .click();
}

test('preserves the laboratory and traps only the top dialog, including keyboard dragging', async ({
  page,
}, info) => {
  const { project, dataset } = await laboratory(page);
  try {
    await enterLaboratory(page);
    const search = page.getByRole('searchbox', { name: 'Cerca esperimenti' });
    await search.fill('preserved search');
    const opener = page.getByRole('button', {
      name: 'Nuovo Esperimento',
      exact: true,
    });
    await opener.click();
    const editor = page.getByRole('region', { name: 'Editor esperimento' });
    await expect(editor).toBeVisible();
    await expect(
      page.getByRole('complementary', { name: 'Catalogo' }),
    ).toBeVisible();
    await expect(
      page.locator('input[placeholder="Cerca esperimenti…"]'),
    ).toHaveValue('preserved search');
    await expect(search).toHaveCount(0);
    await page.mouse.click(2, 2);
    await expect(editor).toBeVisible();
    await page
      .getByRole('button', { name: 'Aggiungi Algoritmi', exact: true })
      .click();
    const card = page.getByRole('button', { name: 'XGBoost', exact: true });
    await page.getByLabel('Cerca nel catalogo').fill('XGBoost');
    const catalog = page.getByRole('complementary');
    const back = catalog.getByRole('button', { name: 'Tutte le categorie' });
    await back.click();
    await expect(
      catalog.getByRole('button', { name: 'Algoritmi', exact: true }),
    ).toBeFocused();
    await expect(back).toBeDisabled();
    await catalog
      .getByRole('button', { name: 'Algoritmi', exact: true })
      .press('Enter');
    await page.getByLabel('Cerca nel catalogo').fill('XGBoost');
    await card.click();
    const configuration = page.getByRole('dialog', { name: 'XGBoost' });
    await expect(configuration).toBeVisible();
    const cancel = configuration.getByRole('button', { name: 'Annulla' });
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(
      configuration.getByRole('button', { name: 'Conferma' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
    await expect(editor).toBeVisible();
    await card.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(editor).toBeVisible();
    await expect(configuration).toHaveCount(0);
    await expect(card).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(search).toHaveValue('preserved search');
    await opener.click();
    await addStep(page, 'PowerFeatures', 'x', '_sq');
    await addCanvasItem(page, 'Preprocessing', 'StandardScaler');
    const features = page.getByRole('group', {
      name: 'Feature del passaggio',
      exact: true,
    });
    await expect(
      features.getByRole('button', { name: 'x_sq', exact: true }),
    ).toContainText('Generata');
    await expect(
      features.getByRole('button', { name: 'y', exact: true }),
    ).toHaveCount(0);
    await features.getByRole('button', { name: 'x_sq', exact: true }).click();
    await expect(
      features.getByRole('button', { name: 'x_sq', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('step-feature-cards.png') });
    await page.getByRole('button', { name: 'Annulla' }).click();
    await closeCatalog(page);
    const first = page.getByRole('button', {
      name: '1. PowerFeatures',
      exact: true,
    });
    await first.dblclick();
    await page.getByRole('button', { name: 'Rimuovi passaggio' }).click();
    await expect(first).toHaveCount(0);
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});
