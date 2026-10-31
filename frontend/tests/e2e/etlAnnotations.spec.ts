import { expect, test, type Page } from '@playwright/test';

async function openFlow(page: Page) {
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Canvas annotations verification' })
    .click();
  await page.getByRole('tab', { name: /^ETL/ }).click();
  await page
    .locator('.etl-resource-grid article')
    .filter({ hasText: 'Annotated draft' })
    .click();
  await expect(page.locator('.etl-diagram-node')).toHaveCount(3);
}

test('annotations persist, follow live reorder and orientation, and keep selection separate', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: 'Canvas annotations verification' },
    })
  ).json();
  const definition = {
    version: 2,
    output: 'second',
    nodes: ['source', 'first', 'second'].map((id, index) => ({
      id,
      operation: index ? 'sort' : 'extract',
      label: index
        ? id
        : 'Source with a deliberately long name spanning several lines',
      configured: false,
      parameters: {},
      position: { x: 0, y: 0 },
    })),
    edges: [
      { id: 'one', source: 'source', target: 'first', port: 'input' },
      { id: 'two', source: 'first', target: 'second', port: 'input' },
    ],
  };
  const etl = await (
    await page.request.post(`/api/v1/projects/${project.id}/etls`, {
      data: { name: 'Annotated draft', definition },
    })
  ).json();
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openFlow(page);
    const canvas = page.locator('.etl-diagram');
    const first = canvas.locator('[data-id="first"] .etl-diagram-node');
    const second = canvas.locator('[data-id="second"] .etl-diagram-node');
    const source = canvas.locator('[data-id="source"] .etl-diagram-node');
    await source.hover();
    await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
    const sourcePort = await source.locator('.etl-handle-right').boundingBox();
    const firstPort = await first.locator('.etl-handle-left').boundingBox();
    expect(Math.abs(sourcePort!.y - firstPort!.y)).toBeLessThan(1);
    await first.hover();
    await expect(first.locator('.etl-operation-icon')).toHaveCSS(
      'transform',
      'matrix(1.3, 0, 0, 1.3, 0, 0)',
    );
    const viewport = canvas.locator('.react-flow__viewport');
    const transform = await viewport.getAttribute('style');
    await first.dblclick();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Annulla', exact: true }).click();
    await expect(viewport).toHaveAttribute('style', transform!);
    await first.click();
    await second.hover();
    await expect(
      page.getByRole('tooltip', { name: 'Dettagli second' }),
    ).toBeVisible();
    await expect(canvas.locator('.react-flow__edge')).toHaveCount(0);
    await page.mouse.move(0, 0);
    await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
    await page
      .getByRole('button', { name: 'Annotazioni', exact: true })
      .click();
    await page.getByRole('button', { name: 'Rettangolo con testo' }).click();
    await expect(page.getByLabel('Associazione al nodo')).toHaveValue('first');
    const shape = canvas.locator('.knowledge-shape');
    await shape.dblclick();
    await canvas.locator('textarea').fill('Documented step');
    await canvas.locator('textarea').press('Escape');
    await canvas.getByRole('button', { name: 'Zoom In' }).click();
    await page.waitForTimeout(250);
    const zoomed = await viewport.getAttribute('style');
    await page.getByRole('button', { name: 'Blocca modifiche' }).click();
    await page.getByRole('button', { name: 'Seleziona', exact: true }).click();
    await page.waitForTimeout(250);
    await expect(viewport).toHaveAttribute('style', zoomed!);
    await page
      .getByRole('button', { name: 'Freccia curva', exact: true })
      .click();
    await page
      .getByLabel('Aggancio inizio')
      .selectOption({ label: 'first · destra' });
    await page
      .getByLabel('Aggancio fine')
      .selectOption({ label: 'Documented step · sinistra' });

    await page
      .getByRole('button', { name: 'Annotazioni', exact: true })
      .click();
    await first.hover();
    await expect(canvas.locator('.react-flow__edge-connection')).toHaveCount(1);
    const from = await first.boundingBox();
    const to = await second.boundingBox();
    const noteBefore = await shape.boundingBox();
    await page.mouse.move(from!.x + 70, from!.y + 40);
    await page.mouse.down();
    await page.mouse.move(to!.x + 70, to!.y + 40, { steps: 16 });
    // Assert both the displaced peer and attached note before releasing.
    await expect
      .poll(async () => (await second.boundingBox())!.x)
      .toBeLessThan(to!.x - 40);
    await expect
      .poll(async () => (await shape.boundingBox())!.x)
      .toBeGreaterThan(noteBefore!.x + 40);
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          (await first.boundingBox())!.x > (await second.boundingBox())!.x,
      )
      .toBe(true);
    const orientation = page.getByRole('switch', {
      name: 'Disposizione verticale',
    });
    const track = await orientation.locator('.etl-switch-track').boundingBox();
    expect(track!.width).toBe(72);
    expect(track!.height).toBe(24);
    expect((await orientation.boundingBox())!.height).toBeGreaterThanOrEqual(
      44,
    );
    await orientation.focus();
    await orientation.press('Space');
    await expect(orientation).toBeChecked();
    await expect
      .poll(
        async () =>
          (await first.boundingBox())!.y > (await second.boundingBox())!.y,
      )
      .toBe(true);
    await page.getByRole('button', { name: 'Salva bozza' }).click();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/v1/etls/${etl.id}`)).json())
            .definition.annotations?.shapes[0]?.text,
      )
      .toBe('Documented step');
    await page.reload();
    await openFlow(page);
    await expect(page.locator('.knowledge-shape')).toContainText(
      'Documented step',
    );
    const saved = (
      await (await page.request.get(`/api/v1/etls/${etl.id}`)).json()
    ).definition;
    expect(saved.annotations.connections[0].start).toEqual({
      kind: 'node',
      id: 'first',
      port: 'right',
    });
    expect(saved.annotations.connections[0].end.kind).toBe('shape');

    await expect(
      page.getByRole('switch', { name: 'Disposizione verticale' }),
    ).not.toBeChecked();
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});
