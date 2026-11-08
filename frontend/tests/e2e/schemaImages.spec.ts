import { expect, test } from '@playwright/test';

test('Schema images support lock, proportional sizing, history and persistence', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: `Schema images ${Date.now()}` },
    })
  ).json();
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: 'Nuovo schema', exact: true }).click();
  await page.getByRole('textbox', { name: 'Titolo Schema' }).fill('Images');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 400;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#D17A90';
    context.fillRect(0, 0, 400, 400);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('File immagine').setInputFiles({
    name: 'Picture.PNG',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  const node = page.locator('.react-flow__node-image');
  await expect(node).toHaveCount(1);
  await expect(node.locator('img')).toHaveJSProperty('naturalWidth', 800);
  await node.click();
  await page.getByLabel('Larghezza', { exact: true }).fill('300');
  await expect(page.getByLabel('Altezza', { exact: true })).toHaveValue('150');
  await page
    .getByRole('button', { name: 'Blocca modifiche', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Inserisci immagine', exact: true }),
  ).toBeDisabled();
  await page.getByRole('region', { name: 'Canvas Schema' }).press('Delete');
  await expect(node).toHaveCount(1);
  await page.getByRole('button', { name: 'Mano', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Inserisci immagine', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Seleziona', exact: true }).click();
  await node.click();
  await page.keyboard.press('Delete');
  await expect(node).toHaveCount(0);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect(node).toHaveCount(1);
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(node).toBeVisible();
  await expect(page.locator('.knowledge-page-header [role=status]')).toHaveText(
    '',
  );
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await page.reload();
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: /Images Modificato/ }).click();
  await expect(node.locator('img')).toHaveJSProperty('naturalWidth', 800);
  expect(
    (await page.request.delete(`/api/v1/records/${project.id}`)).status(),
  ).toBe(204);
});
