import { expect, Page } from '@playwright/test';

export async function addCanvasItem(page: Page, kind: string, name: string) {
  await page
    .getByRole('button', { name: `Aggiungi ${kind}`, exact: true })
    .click();
  await page
    .getByRole('button', { name: `Aggiungi ${name}`, exact: true })
    .click();
}
export async function closeCatalog(page: Page) {
  const close = page.getByRole('button', { name: 'Chiudi catalogo' });
  if (await close.count()) await close.click();
}
export async function confirmCanvas(page: Page) {
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Conferma', exact: true })
    .click();
  await closeCatalog(page);
}
export async function addModel(page: Page, name: string, count?: string) {
  await addCanvasItem(page, 'Algoritmo', name);
  if (count) await page.getByLabel('n_estimators', { exact: true }).fill(count);
  await confirmCanvas(page);
}
export async function addFeature(page: Page, name: string) {
  await addCanvasItem(page, 'Features', name);
  await closeCatalog(page);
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
  await picker.getByRole('button', { name: /Seleziona feature/ }).click();
  await picker
    .getByRole('checkbox', { name: new RegExp(`^${feature}( Generata)?$`) })
    .check();
  await page.keyboard.press('Escape');
  if (suffix) await page.getByLabel('suffix', { exact: true }).fill(suffix);
  await confirmCanvas(page);
  await expect(page.getByText('Anteprima pronta', { exact: true })).toBeVisible(
    { timeout: 30000 },
  );
}
export async function launch(page: Page) {
  await expect(
    page.getByRole('button', { name: /Lancia Esperimento/ }),
  ).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: /Lancia Esperimento/ }).click();
}
