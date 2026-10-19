import { expect, test, Page } from '@playwright/test';
import { laboratory, removeLaboratory } from './canvasLaboratory';
import { addCanvasItem, addStep, closeCatalog } from './canvasActions';

async function enterLaboratory(page: Page) {
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Launch browser verification' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
  await page
    .locator('.laboratory-card')
    .filter({ hasText: 'Launch laboratory' })
    .getByRole('button', { name: 'Visualizza dettagli' })
    .click();
}

test('preserves the laboratory and traps only the top dialog, including keyboard dragging', async ({
  page,
}, info) => {
  const { project, dataset } = await laboratory(page);
  try {
    await enterLaboratory(page);
    const search = page.getByRole('searchbox', { name: 'Cerca esperimenti' });
    await search.fill('preserved search');
    const opener = page.getByRole('button', {
      name: 'Nuovo Esperimento',
      exact: true,
    });
    await opener.click();
    const editor = page.getByRole('region', { name: 'Editor esperimento' });
    await expect(editor).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Catalogo Componenti' }),
    ).toBeVisible();
    await expect(
      page.locator('input[placeholder="Cerca esperimenti…"]'),
    ).toHaveValue('preserved search');
    await expect(search).toHaveCount(0);
    await page.mouse.click(2, 2);
    await expect(editor).toBeVisible();
    await page
      .getByRole('button', { name: 'Aggiungi Algoritmi', exact: true })
      .click();
    const card = page.getByRole('button', { name: 'XGBoost', exact: true });
    await page.getByLabel('Cerca nel catalogo').fill('XGBoost');
    await closeCatalog(page);
    const catalog = page.getByRole('complementary');
    const toggle = catalog.getByRole('button', { name: 'Mostra catalogo' });
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect((await catalog.boundingBox())!.width).toBe(56);
    await expect(card).toBeHidden();
    await toggle.press('Tab');
    await expect(page.getByLabel('Nome esperimento')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(toggle).toBeFocused();
    await toggle.press('Enter');
    await expect(
      catalog.getByRole('button', { name: 'Nascondi catalogo' }),
    ).toBeFocused();
    await expect(page.getByLabel('Cerca nel catalogo')).toHaveValue('XGBoost');
    await card.click();
    await expect(page.getByRole('dialog', { name: 'XGBoost' })).toHaveCount(0);
    await card.press('Enter');
    const configuration = page.getByRole('dialog', { name: 'XGBoost' });
    await expect(configuration).toBeVisible();
    const cancel = configuration.getByRole('button', { name: 'Annulla' });
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(
      configuration.getByRole('button', { name: 'Conferma' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
    await expect(editor).toBeVisible();
    await card.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(editor).toBeVisible();
    await expect(configuration).toHaveCount(0);
    await expect(card).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(search).toHaveValue('preserved search');
    await opener.click();
    await addStep(page, 'PowerFeatures', 'x', '_sq');
    await addCanvasItem(page, 'Preprocessing', 'StandardScaler');
    const features = page.getByRole('group', {
      name: 'Feature del passaggio',
      exact: true,
    });
    await expect(
      features.getByRole('button', { name: 'x_sq', exact: true }),
    ).toContainText('Generata');
    await expect(
      features.getByRole('button', { name: 'y', exact: true }),
    ).toHaveCount(0);
    await features.getByRole('button', { name: 'x_sq', exact: true }).click();
    await expect(
      features.getByRole('button', { name: 'x_sq', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('step-feature-cards.png') });
    await page.getByRole('button', { name: 'Annulla' }).click();
    await closeCatalog(page);
    const first = page.getByRole('button', {
      name: '1. PowerFeatures',
      exact: true,
    });
    await first.dblclick();
    await page.getByRole('button', { name: 'Rimuovi passaggio' }).click();
    await expect(first).toHaveCount(0);
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
  }
});

test('touch toggles feature cards and drags from the whole catalog card', async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1280, height: 1000 },
  });
  const page = await context.newPage();
  const { project, dataset } = await laboratory(page);
  try {
    await enterLaboratory(page);
    await page
      .getByRole('button', { name: 'Nuovo Esperimento', exact: true })
      .tap();
    await page
      .getByRole('complementary')
      .getByRole('button', { name: 'Nascondi catalogo' })
      .tap();
    await page
      .getByRole('complementary')
      .getByRole('button', { name: 'Mostra catalogo' })
      .tap();
    await expect(
      page.getByRole('heading', { name: 'Catalogo Componenti' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Aggiungi Preprocessing', exact: true })
      .tap();
    const card = page.getByRole('button', {
      name: 'StandardScaler',
      exact: true,
    });
    const slot = page.getByRole('region', {
      name: 'Preprocessing',
      exact: true,
    });
    await page.getByLabel('Cerca nel catalogo').fill('StandardScaler');
    await card.scrollIntoViewIfNeeded();
    const source = (await card.boundingBox())!;
    const target = (await slot.boundingBox())!;
    const session = await context.newCDPSession(page);
    const point = {
      x: source.x + source.width / 2,
      y: source.y + source.height / 2,
    };
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point],
    });
    await page.waitForTimeout(300);
    for (let i = 1; i <= 10; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            x: point.x + ((target.x + target.width / 2 - point.x) * i) / 10,
            y: point.y + ((target.y + target.height / 2 - point.y) * i) / 10,
          },
        ],
      });
    }
    await expect(slot).toHaveClass(/drop-target/);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    const configuration = page.getByRole('dialog', { name: 'StandardScaler' });
    await expect(configuration).toBeVisible();
    const feature = configuration.getByRole('button', {
      name: 'x',
      exact: true,
    });
    await feature.tap();
    await expect(feature).toHaveAttribute('aria-pressed', 'true');
    await feature.tap();
    await expect(feature).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await removeLaboratory(page, project.id, dataset.id);
    await context.close();
  }
});
