import { expect, test } from '@playwright/test';
import { referenceFixture } from './referenceFixture';

for (const theme of ['dark', 'light']) {
  for (const width of [1280, 390]) {
    test(`explicit card controls and deletion confirmation ${theme} ${width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (value) => localStorage.setItem('empiricml_studio_theme', value),
        theme,
      );
      await referenceFixture(page);
      await page.goto('/');
      const card = page.locator('.project-card');
      for (const layout of ['Vista griglia', 'Vista elenco']) {
        await page.getByRole('button', { name: layout }).click();
        await expect(card).not.toHaveAttribute('tabindex');
        await expect(card).not.toHaveAttribute('role');
        await card.locator('h2').click();
        await expect(card).toBeVisible();
        const color = await card.evaluate(
          (node) => getComputedStyle(node).background,
        );
        await card.hover();
        expect(
          await card.evaluate((node) => getComputedStyle(node).background),
        ).toBe(color);
        const remove = card.getByRole('button', {
          name: 'Elimina progetto Fotball',
        });
        await remove.click();
        const dialog = page.getByRole('dialog');
        await expect(
          dialog.getByRole('button', { name: 'Annulla' }),
        ).toBeFocused();
        const input = dialog.getByLabel('Digita delete per confermare');
        const confirm = dialog.getByRole('button', {
          name: 'Elimina definitivamente',
        });
        for (const invalid of ['', 'DELETE', 'delete ', ' delete']) {
          await input.fill(invalid);
          await expect(confirm).toBeDisabled();
        }
        await input.fill('delete');
        await expect(confirm).toBeEnabled();
        await confirm.focus();
        await page.keyboard.press('Tab');
        await expect(input).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(remove).toBeFocused();
        await remove.click();
        await expect(input).toHaveValue('');
        await page.keyboard.press('Escape');
      }
      await card.getByRole('button', { name: 'Visualizza dettagli' }).focus();
      await page.keyboard.press('Enter');
      const laboratory = page.locator('.laboratory-card');
      const actions = laboratory.locator('.card-actions');
      const details = actions.getByRole('button', {
        name: 'Visualizza dettagli',
      });
      await expect
        .poll(async () => {
          const container = await actions.boundingBox();
          const button = await details.boundingBox();
          return Math.abs(container!.width - button!.width);
        })
        .toBeLessThan(1);
      const detailsBox = await details.boundingBox();
      const secondaryBox = await actions
        .locator('.laboratory-secondary-actions')
        .boundingBox();
      expect(secondaryBox!.y).toBeGreaterThanOrEqual(
        detailsBox!.y + detailsBox!.height,
      );
      await laboratory.locator('h3').click();
      await expect(laboratory).toBeVisible();
      await expect(laboratory).not.toHaveAttribute('role');
      const remove = laboratory.getByRole('button', {
        name: 'Elimina laboratorio Fotball',
      });
      await remove.click();
      await page.getByLabel('Digita delete per confermare').fill('delete');
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      let requests = 0;
      await page.route('**/records/*', async (route) => {
        requests++;
        await pending;
        await route.fulfill({
          status: 409,
          json: { detail: 'Active jobs prevent deletion' },
        });
      });
      await page
        .getByRole('button', { name: 'Elimina definitivamente' })
        .click();
      await expect(
        page.getByRole('button', { name: 'Elimina definitivamente' }),
      ).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeVisible();
      release();
      await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
        'Active jobs',
      );
      expect(requests).toBe(1);
      await page.getByRole('button', { name: 'Annulla' }).click();
      await expect(remove).toBeFocused();
      await page.screenshot({
        path: info.outputPath('laboratory-card.png'),
        fullPage: true,
      });
      await laboratory
        .getByRole('button', { name: 'Visualizza dettagli' })
        .click();
      const compact = page.getByRole('switch', { name: 'Vista Compatta' });
      await compact.focus();
      await page.keyboard.press('Space');
      await expect(compact).toBeChecked();
      await page.keyboard.press('Enter');
      await expect(compact).not.toBeChecked();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  }
}
