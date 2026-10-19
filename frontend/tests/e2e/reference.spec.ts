import { expect, test, Page, TestInfo } from '@playwright/test';
import { referenceFixture, referenceProject } from './referenceFixture';

async function capture(page: Page, info: TestInfo, name: string) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    animations: 'disabled',
  });
}

for (const theme of ['dark', 'light']) {
  for (const viewport of [
    { width: 1672, height: 941 },
    { width: 1280, height: 900 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    test(`five reference pages ${theme} ${viewport.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(
        (value) => localStorage.setItem('empiricml_studio_theme', value),
        theme,
      );
      await referenceFixture(page);
      await page.goto('/');
      await expect(
        page
          .locator('.project-card')
          .filter({ hasText: 'Fotball' })
          .getByRole('button', { name: 'Visualizza dettagli' }),
      ).toBeVisible();
      await capture(page, info, 'projects');
      await page.getByRole('button', { name: 'Vista elenco' }).click();
      await expect(page.locator('.project-list')).toBeVisible();
      await page.getByRole('button', { name: 'Vista griglia' }).click();
      await page
        .locator('.project-card')
        .getByRole('button', { name: 'Visualizza dettagli' })
        .click();
      await capture(page, info, 'project');
      await page
        .locator('.laboratory-card')
        .filter({ hasText: 'Fotball' })
        .getByRole('button', { name: 'Visualizza dettagli' })
        .click();
      await capture(page, info, 'laboratory');
      await page
        .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
        .click();
      await expect(
        page.getByText('Anteprima pronta', { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: /^Espandi / })).toHaveCount(
        4,
      );
      if (viewport.width < 768)
        await page.getByRole('button', { name: 'Nascondi catalogo' }).click();
      await expect(
        page.getByRole('button', { name: 'Torna al laboratorio' }),
      ).toBeInViewport();
      await capture(page, info, 'editor');
      await page.getByRole('button', { name: 'Torna al laboratorio' }).click();
      await page
        .getByRole('row', { name: /Dettagli esperimento.*Copia/ })
        .click();
      await expect(
        page.getByRole('table', {
          name: 'Importanza delle feature: media e valori per fold',
        }),
      ).toBeVisible();
      await capture(page, info, 'experiment');
      await expect(
        page.getByRole('button', { name: 'Cronologia selezioni' }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', {
          name: 'Importanza delle feature',
          exact: true,
        }),
      ).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('row', { name: /Dettagli esperimento.*Copia/ }),
      ).toBeFocused();
    });
  }
}

test('long names and many cards remain contained', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const project = structuredClone(referenceProject);
  project.name = 'Research '.repeat(20);
  project.laboratories = Array.from({ length: 7 }, (_, index) => ({
    ...project.laboratories[0],
    id: String(index),
    name: 'Long laboratory '.repeat(12),
  }));
  await referenceFixture(page, project);
  await page.goto('/');
  await page
    .locator('.project-card')
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await capture(page, info, 'long-names');
});
