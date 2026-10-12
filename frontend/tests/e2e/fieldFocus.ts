import { expect, Locator, Page } from '@playwright/test';

export async function expectFieldFocus(page: Page, field: Locator) {
  await field.scrollIntoViewIfNeeded();
  const before = await field.boundingBox();
  await field.click();
  await expect(field).toBeFocused();
  const check = async () => {
    const focus = await field.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        width: style.outlineWidth,
        offset: style.outlineOffset,
        style: style.outlineStyle,
        theme: getComputedStyle(document.documentElement)
          .getPropertyValue('--focus-ring')
          .trim(),
      };
    });
    expect(focus.width).toBe('2px');
    expect(focus.offset).toBe('-2px');
    expect(focus.style).toBe('solid');
    await expect(field).toHaveCSS(
      'outline-color',
      focus.theme === '#10b981' ? 'rgb(16, 185, 129)' : 'rgb(5, 150, 105)',
    );
    expect((await field.boundingBox())?.width).toBe(before?.width);
  };
  await check();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(field).toBeFocused();
  await check();
}
