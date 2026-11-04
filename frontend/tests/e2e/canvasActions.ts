import { experimentLabel } from '../../src/components/experimentLabels';
import { expect, Page } from '@playwright/test';

export async function openCatalog(page: Page, kind: string) {
  await closeCatalog(page);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: kind, exact: true })
    .click();
}
export async function addCanvasItem(page: Page, kind: string, name: string) {
  await openCatalog(page, kind);
  const catalog = page.getByRole('complementary');
  await catalog
    .getByRole('button', {
      name: kind === 'Features' ? name : experimentLabel(name),
      exact: true,
    })
    .click();
}
export async function closeCatalog(page: Page) {
  const back = page.getByRole('button', { name: 'Tutte le categorie' });
  if (await back.isEnabled()) await back.click();
}
export async function confirmCanvas(page: Page) {
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: 'Conferma', exact: true })
    .click();
}
export async function addModel(page: Page, name: string, count?: string) {
  await addCanvasItem(page, 'Algoritmi', name);
  if (count) {
    await page
      .getByLabel('Modalità n_estimators', { exact: true })
      .selectOption('fixed');
    await page.getByLabel('n_estimators', { exact: true }).fill(count);
  }
  await confirmCanvas(page);
}
export async function addFeature(page: Page, name: string) {
  await addCanvasItem(page, 'Features', name);
  await closeCatalog(page);
}
export async function waitForPreview(page: Page) {
  await expect(
    page.getByRole('region', { name: 'Editor esperimento' }),
  ).toHaveAttribute('data-preview-ready', 'true', { timeout: 30000 });
}
export async function addStep(
  page: Page,
  transformer: string,
  feature: string,
  suffix?: string,
) {
  await addCanvasItem(page, 'Preprocessing', transformer);
  const picker = page.getByRole('group', {
    name: 'Feature del passaggio',
    exact: true,
  });
  await picker.getByRole('button', { name: feature, exact: true }).click();
  if (suffix) await page.getByLabel('suffix', { exact: true }).fill(suffix);
  await confirmCanvas(page);
  await waitForPreview(page);
}
export async function launch(page: Page) {
  await expect(
    page.getByRole('button', { name: /Lancia Esperimento/ }),
  ).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
}

export async function addBaseline(page: Page) {
  await addCanvasItem(page, 'Algoritmi', 'Baseline native');
  await expect(page.locator('.baseline-recipes article')).toHaveCount(10);
  await confirmCanvas(page);
}
export async function removeBaseline(page: Page) {
  await page
    .getByLabel('Canvas esperimento', { exact: true })
    .getByRole('button', { name: 'Baseline Native' })
    .press('Enter');
  await page.getByRole('button', { name: 'Rimuovi passaggio' }).click();
}
