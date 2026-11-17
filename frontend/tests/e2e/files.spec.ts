import { readFile } from 'node:fs/promises';
import { expect, test } from './test';

test('Knowledge Files uploads arbitrary duplicates, downloads bytes and deletes independently', async ({
  page,
  request,
}) => {
  const project = await (
    await request.post('/api/v1/projects', {
      data: { name: `Files ${Date.now()}` },
    })
  ).json();
  try {
    await page.goto('/');
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: 'Docs', exact: true }).click();
    await page.getByRole('button', { name: 'Files', exact: true }).click();
    await page.getByLabel('Carica file').setInputFiles([
      {
        name: 'attachment',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from([0, 1, 2, 255]),
      },
      {
        name: 'attachment',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('second'),
      },
    ]);
    await expect(
      page.getByRole('row', { name: 'attachment', exact: true }),
    ).toHaveCount(2);
    await expect(
      page.getByRole('table', { name: 'Files' }).getByRole('status'),
    ).toHaveCount(0);
    const files = await (
      await request.get(`/api/v1/projects/${project.id}/files`)
    ).json();
    expect(files).toHaveLength(2);
    const downloaded = await request.get(
      `/api/v1/files/${files[0].id}/download`,
    );
    expect([Buffer.from([0, 1, 2, 255]), Buffer.from('second')]).toContainEqual(
      await downloaded.body(),
    );
    await page.reload();
    await page
      .locator('.project-card')
      .filter({ hasText: project.name })
      .click();
    await page.getByRole('button', { name: 'Docs', exact: true }).click();
    await page.getByRole('button', { name: 'Files', exact: true }).click();
    await expect(
      page.getByRole('row', { name: 'attachment', exact: true }),
    ).toHaveCount(2);
    await page
      .getByRole('row', { name: 'attachment', exact: true })
      .first()
      .click({ button: 'right' });
    await expect(
      page.getByRole('menuitem', { name: 'Download', exact: true }),
    ).toHaveAttribute('href', /download$/);
    const downloading = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download', exact: true }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('attachment');
    expect([Buffer.from([0, 1, 2, 255]), Buffer.from('second')]).toContainEqual(
      await readFile((await download.path())!),
    );
    await page
      .getByRole('row', { name: 'attachment', exact: true })
      .first()
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Elimina', exact: true }).click();
    await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
    await expect(
      page.getByRole('row', { name: 'attachment', exact: true }),
    ).toHaveCount(1);
  } finally {
    expect(
      (await request.delete(`/api/v1/records/${project.id}`)).status(),
    ).toBe(204);
  }
});
