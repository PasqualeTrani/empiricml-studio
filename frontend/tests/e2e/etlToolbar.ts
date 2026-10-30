import { expect, type Locator, type Page } from '@playwright/test';

export async function verifyEtlToolbar(page: Page, workspace: Locator) {
  const toolbar = workspace.getByRole('group', { name: 'Catalogo Nodi' });
  await expect(toolbar.getByRole('button')).toHaveCount(21);
  await expect(toolbar.getByRole('searchbox')).toHaveCount(0);
  for (const label of [
    'Estrai',
    'Seleziona colonne',
    'Trasforma datetime',
    'Append',
  ])
    await expect(
      toolbar.getByRole('button', { name: `Aggiungi ${label}`, exact: true }),
    ).toBeVisible();
  await expect
    .poll(() =>
      toolbar
        .locator('img')
        .evaluateAll((images) =>
          images.every(
            (image) =>
              image instanceof HTMLImageElement &&
              image.complete &&
              image.naturalWidth > 0 &&
              image.width === 32,
          ),
        ),
    )
    .toBe(true);
  const button = toolbar.getByRole('button', {
    name: 'Aggiungi Estrai',
    exact: true,
  });
  const before = await button.boundingBox();
  expect(before!.width).toBeGreaterThanOrEqual(44);
  expect(before!.height).toBeGreaterThanOrEqual(44);
  await button.focus();
  await expect(button.getByRole('tooltip')).toBeVisible();
  await expect
    .poll(() =>
      button
        .locator('img')
        .evaluate((image) => getComputedStyle(image).transform),
    )
    .toBe('matrix(1.3, 0, 0, 1.3, 0, 0)');
  expect(await button.boundingBox()).toEqual(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() =>
      button
        .locator('img')
        .evaluate((image) =>
          parseFloat(getComputedStyle(image).transitionDuration),
        ),
    )
    .toBeLessThan(0.001);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const bounds = await toolbar.boundingBox();
  const diagram = await workspace.locator('.etl-diagram').boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(diagram!.y);
}
