import { expect, test } from '@playwright/test';
import { referenceFixture, referenceProject } from './referenceFixture';
import { addFeature, addModel } from './canvasActions';

async function enter(page: import('@playwright/test').Page) {
  await referenceFixture(page);
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Fotball' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: 'Fotball' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
}

test('returns from both pages with laboratory search, sort, selection, compact mode and focus intact', async ({
  page,
}) => {
  await enter(page);
  await page.route('**/feature-importances?*', (route) =>
    route.fulfill({ json: [] }),
  );
  const name = referenceProject.laboratories[0].experiments[0].name;
  await page
    .getByRole('checkbox', { name: `Seleziona esperimento ${name}` })
    .check();
  await page
    .getByRole('searchbox', { name: 'Cerca esperimenti' })
    .fill('Copia');
  const compact = page.getByRole('switch', { name: 'Vista Compatta' });
  await compact.click();
  const sort = page.getByRole('button', {
    name: 'Nome esperimento',
    exact: true,
  });
  await sort.click();
  const direction = await sort.locator('..').getAttribute('aria-sort');
  const copy = page.getByRole('button', { name: 'Crea da selezionato' });
  await copy.click();
  await expect(
    page.getByRole('textbox', { name: 'Nome esperimento' }),
  ).toHaveValue(`${name} · Copia`);
  await expect(
    page.getByRole('button', { name: 'Comprimi Features' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(copy).toBeFocused();
  await expect(compact).toHaveAttribute('aria-checked', 'true');
  await expect(sort.locator('..')).toHaveAttribute('aria-sort', direction!);
  await expect(
    page.getByRole('searchbox', { name: 'Cerca esperimenti' }),
  ).toHaveValue('Copia');
  await expect(
    page.getByRole('checkbox', { name: `Seleziona esperimento ${name}` }),
  ).toBeChecked();
  const row = page.getByRole('row', {
    name: `Dettagli esperimento ${name}`,
    exact: true,
  });
  await row.click();
  await page
    .getByRole('button', { name: 'Importanza delle feature', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Importanza delle feature' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Dettagli esperimento' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await expect(compact).toHaveAttribute('aria-checked', 'true');
});

test('blocks navbar and page dismissal during a submission and restores navigation after failure', async ({
  page,
}) => {
  await enter(page);
  await page
    .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
    .click();
  await expect(
    page.getByText('Anteprima pronta', { exact: true }),
  ).toBeVisible();
  await addFeature(page, 'home_rate_win_overall');
  await addModel(page, 'CatBoost');
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/experiment-batches', async (route) => {
    await pending;
    await route.fulfill({ status: 409, json: { detail: 'Launch rejected' } });
  });
  await page.getByRole('button', { name: 'Lancia Esperimento' }).click();
  const home = page.getByRole('button', {
    name: 'EmpiricML Studio - Torna ai Progetti',
  });
  await expect(home).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Torna al laboratorio' }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('region', { name: 'Editor esperimento' }),
  ).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('Launch rejected');
  await expect(home).toBeEnabled();
  await home.click();
  await expect(
    page.getByRole('heading', { name: /Progetti di Machine Learning/ }),
  ).toBeVisible();
});
