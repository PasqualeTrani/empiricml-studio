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
      focus.theme === '#da9f93'
        ? 'rgb(218, 159, 147)'
        : focus.theme === '#00e1bd'
          ? 'rgb(0, 225, 189)'
          : 'rgb(5, 150, 105)',
    );
    expect((await field.boundingBox())?.width).toBe(before?.width);
  };
  await check();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(field).toBeFocused();
  await check();
}
