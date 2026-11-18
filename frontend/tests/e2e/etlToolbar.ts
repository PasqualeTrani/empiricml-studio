import { expect, type Locator, type Page } from '@playwright/test';

export async function verifyEtlToolbar(page: Page, workspace: Locator) {
  const toolbar = workspace.getByRole('group', { name: 'Catalogo Nodi' });
  await expect(toolbar.getByRole('button')).toHaveCount(23);
  await expect(toolbar.getByRole('searchbox')).toHaveCount(0);
  for (const label of [
    'Estrai',
    'Seleziona colonne',
    'Trasforma datetime',
    'Append',
    'Funzione Custom',
    'Pipeline',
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
  await verifyAnnotationToolbar(workspace);
}

async function verifyAnnotationToolbar(workspace: Locator) {
  const frame = workspace.locator('.etl-catalog-slot');
  const pencil = workspace.getByRole('button', {
    name: 'Annotazioni',
    exact: true,
  });
  // Compare page-relative geometry so normal scrolling does not mask layout changes.
  const position = (element: Locator) =>
    element.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return {
        x: rect.x + window.scrollX,
        y: rect.y + window.scrollY,
        width: rect.width,
        height: rect.height,
      };
    });
  const frameBefore = await position(frame);
  const pencilBefore = await position(pencil);
  await pencil.click();
  await expect(pencil).toBeFocused();
  expect(await position(pencil)).toEqual(pencilBefore);
  expect(await position(frame)).toEqual(frameBefore);
  const tools = frame.getByRole('complementary', {
    name: 'Elementi annotazione ETL',
  });
  await expect(tools).toBeVisible();
  await expect(
    workspace.getByRole('group', { name: 'Catalogo Nodi' }),
  ).toHaveCount(0);
  await expect(tools.locator('.diagram-history')).toHaveCount(0);
  const sizes = await tools
    .locator('.diagram-toolbar-bar button')
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        const icon = getComputedStyle(button.querySelector('svg')!);
        return [
          rect.width,
          rect.height,
          parseFloat(icon.width),
          parseFloat(icon.height),
        ];
      }),
    );
  expect(sizes).toHaveLength(13);
  for (const size of sizes) expect(size).toEqual([44, 44, 32, 32]);
  await pencil.click();
  expect(await position(pencil)).toEqual(pencilBefore);
  expect(await position(frame)).toEqual(frameBefore);
}
