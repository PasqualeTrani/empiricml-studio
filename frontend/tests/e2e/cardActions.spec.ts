import { expect, test } from './test';
import { referenceFixture } from './referenceFixture';

for (const width of [1280]) {
  test(`clickable cards and deletion confirmation at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await referenceFixture(page);
    await page.goto('/');
    const card = page.locator('.project-card');
    await expect(card).toBeVisible();
    const removeProject = card.getByRole('button', {
      name: 'Elimina progetto Fotball',
    });
    await removeProject.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Annulla' })).toBeFocused();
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
    await expect(removeProject).toBeFocused();
    await removeProject.click();
    await expect(input).toHaveValue('');
    await page.keyboard.press('Escape');

    await card.click();
    await page.getByRole('button', { name: 'Laboratori', exact: true }).click();
    const laboratory = page.locator('table[aria-label=Laboratori] tbody tr');
    await expect(laboratory).toBeVisible();
    const removeLab = laboratory.getByRole('button', {
      name: 'Azioni Fotball',
    });
    await removeLab.click();
    await page.getByRole('menuitem', { name: 'Elimina', exact: true }).click();
    await expect(page.getByLabel('Digita delete per confermare')).toHaveCount(
      0,
    );
    await expect(
      page.getByRole('button', { name: 'Elimina definitivamente' }),
    ).toBeEnabled();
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
    await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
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
    await expect(removeLab).toBeFocused();
    await page.screenshot({
      path: info.outputPath('laboratory-card.png'),
      fullPage: true,
    });
    await laboratory.click();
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
