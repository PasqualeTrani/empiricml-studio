import { expect, test, type Page } from '@playwright/test';

const createdProjects: string[] = [];
test.afterEach(async ({ request }) => {
  for (const id of createdProjects.splice(0)) {
    expect((await request.delete(`/api/v1/records/${id}`)).status()).toBe(204);
  }
});

async function enter(page: Page) {
  const result = await page.request.post('/api/v1/projects', {
    data: { name: `Knowledge ${Date.now()}` },
  });
  const project = await result.json();
  createdProjects.push(project.id);
  await page.goto('/');
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
  return project;
}

test('documents import, edit, export and persist without rewriting on opening', async ({
  page,
}) => {
  const project = await enter(page);
  const markdown =
    '# Résumé 🧪\n\n**Strong** and *emphasis*\n\n![image](https://example.com/pic.png)\n\n<script>alert(1)</script>\n\n| a | b |\n| - | - |';
  await page.locator('input[type=file]').setInputFiles({
    name: 'Research.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(markdown),
  });
  const editor = page.getByRole('textbox', { name: 'Corpo documento' });
  await expect(editor).toContainText('Résumé 🧪');
  await expect(
    page.locator('.document-body img, .document-body script'),
  ).toHaveCount(0);
  const resources = await (
    await page.request.get(`/api/v1/projects/${project.id}/documents`)
  ).json();
  const path = `/api/v1/documents/${resources[0].id}`;
  expect((await (await page.request.get(path)).json()).markdown).toBe(markdown);
  await expect(page.getByText('Salvato', { exact: true })).toHaveCount(0);
  await page
    .getByRole('textbox', { name: 'Titolo documento' })
    .fill('Revised research');
  await page.getByRole('button', { name: 'Aggiungi blocco' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Menu blocchi' }),
  ).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Menu blocchi' })
    .getByRole('button', { name: /Titolo 2/ })
    .click();
  await page.keyboard.type('New conclusion');
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await page
    .getByRole('button', { name: /Revised research Modificato/ })
    .click();
  await expect(editor).toContainText('New conclusion');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const exported = await download;
  expect(exported.suggestedFilename()).toBe('Revised research.md');
  const stream = await exported.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const body = Buffer.concat(chunks).toString('utf8');
  for (const fragment of [
    '**Strong**',
    '*emphasis*',
    'Résumé 🧪',
    '![image](https://example.com/pic.png)',
    '<script>alert(1)</script>',
    '| a | b |',
    'New conclusion',
  ])
    expect(body).toContain(fragment);
  await page.reload();
  await page.locator('.project-card').filter({ hasText: project.name }).click();
  await page.getByRole('tab', { name: 'Knowledge', exact: true }).click();
  await page
    .getByRole('button', { name: /Revised research Modificato/ })
    .click();
  await expect(editor).toContainText('New conclusion');
  await page
    .getByRole('button', { name: 'Passa alla lettura', exact: true })
    .click();
  await expect(editor).toHaveAttribute('contenteditable', 'false');
});

test('notebook supports catalog, inline text, deletion, history, attachments and isolated resources', async ({
  page,
}) => {
  const project = await enter(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: 'Nuovo schema', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Canvas Schema' }),
  ).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Titolo Schema' })
    .fill('Architecture');
  const catalog = page.getByRole('complementary', {
    name: 'Elementi Schema',
  });
  await catalog
    .getByRole('button', { name: 'Rettangolo con testo', exact: true })
    .click();
  const node = page.locator('.react-flow__node-shape');
  await expect(node).toHaveCount(1);
  await node.dblclick();
  const text = page.getByRole('textbox', { name: 'Testo elemento' });
  await text.fill('Source');
  await text.press('Delete');
  await expect(node).toHaveCount(1);
  await text.press('Escape');
  await node.click();
  await expect(
    page.getByRole('region', { name: 'Menu elemento' }),
  ).toBeVisible();
  await catalog.getByRole('button', { name: 'Grassetto', exact: true }).click();
  await catalog.getByRole('button', { name: 'Corsivo', exact: true }).click();
  await catalog.getByRole('button', { name: 'Salvia', exact: true }).click();
  await catalog.getByLabel('Larghezza', { exact: true }).fill('220');
  await catalog
    .getByRole('button', { name: 'Freccia curva', exact: true })
    .click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.locator('.react-flow__edge').focus();
  await page.keyboard.press('Enter');
  await catalog
    .getByLabel('Aggancio inizio')
    .selectOption({ label: 'Source · destra' });
  await page.getByRole('region', { name: 'Canvas Schema' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  const resources = await (
    await page.request.get(`/api/v1/projects/${project.id}/diagrams`)
  ).json();
  const diagram = await (
    await page.request.get(`/api/v1/diagrams/${resources[0].id}`)
  ).json();
  expect(diagram.definition.shapes[0]).toMatchObject({
    text: 'Source',
    width: 220,
    color: '#9BB8A5',
    bold: true,
    italic: true,
  });
  expect(diagram.definition.connections[0].start).toMatchObject({
    shapeId: diagram.definition.shapes[0].id,
    port: 'right',
  });
  await page.getByRole('button', { name: 'Nuovo schema', exact: true }).click();
  await expect(page.locator('.react-flow__node-shape')).toHaveCount(0);
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await page.getByRole('button', { name: /Architecture Modificato/ }).click();
  await expect(page.locator('.react-flow__node-shape')).toHaveCount(1);
  await node.click();
  await page.keyboard.press('Delete');
  await expect(node).toHaveCount(0);
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect(node).toHaveCount(1);
  await page.locator('.react-flow__edge').focus();
  await page.keyboard.press('Enter');
  const curveHandle = page.locator(
    '.connection-handle[aria-label="Curvatura"]',
  );
  const curveBefore = await curveHandle.getAttribute('cy');
  const curveBox = (await curveHandle.boundingBox())!;
  await page.mouse.move(
    curveBox.x + curveBox.width / 2,
    curveBox.y + curveBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(curveBox.x + 30, curveBox.y - 40, { steps: 5 });
  await page.mouse.up();
  await expect(curveHandle).not.toHaveAttribute('cy', curveBefore!);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await page.locator('.react-flow__edge').focus();
  await page.keyboard.press('Enter');
  const startHandle = page.locator('.connection-handle[aria-label="Inizio"]');
  const startBox = (await startHandle.boundingBox())!;
  await page.mouse.move(
    startBox.x + startBox.width / 2,
    startBox.y + startBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(startBox.x + 80, startBox.y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(catalog.getByLabel('Aggancio inizio')).toHaveValue('');
  expect(errors).toEqual([]);
  const canvasBounds = await page
    .getByRole('region', { name: 'Canvas Schema' })
    .boundingBox();
  const catalogBounds = await catalog.boundingBox();
  expect(catalogBounds!.y).toBeLessThan(canvasBounds!.y + 80);
  await expect(
    catalog.getByRole('button', { name: 'Rettangolo con testo', exact: true }),
  ).toHaveText('');
  await catalog.getByRole('button', { name: 'Mano', exact: true }).click();
  await expect(
    catalog.getByRole('button', { name: 'Mano', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await catalog.getByRole('button', { name: 'Seleziona', exact: true }).click();
  await catalog
    .getByRole('button', { name: 'Blocca modifiche', exact: true })
    .click();
  await expect(
    catalog.getByRole('button', { name: 'Rettangolo con testo', exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Menu elemento' })).toHaveCount(
    0,
  );
  await catalog
    .getByRole('button', { name: 'Blocca modifiche', exact: true })
    .click();
  await page.setViewportSize({ width: 1000, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('concurrent tabs preserve local edits and resolve by saving a copy', async ({
  page,
}) => {
  const project = await enter(page);
  await page
    .getByRole('button', { name: 'Nuovo documento', exact: true })
    .click();
  const title = page.getByRole('textbox', { name: 'Titolo documento' });
  await expect(title).toBeVisible();
  const [resource] = await (
    await page.request.get(`/api/v1/projects/${project.id}/documents`)
  ).json();
  await page.request.put(`/api/v1/documents/${resource.id}`, {
    data: { title: 'Remote version', markdown: 'Remote body', revision: 1 },
  });
  await title.fill('Local version');
  await expect(
    page.getByText('Conflitto: modificato in un’altra scheda'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await expect(title).toHaveValue('Local version');
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  await expect(title).toHaveValue('Local version · Copia');
  expect(
    (await (await page.request.get(`/api/v1/documents/${resource.id}`)).json())
      .title,
  ).toBe('Remote version');
  await title.fill('Immediate navigation');
  await page
    .getByRole('button', { name: 'EmpiricML Studio - Torna ai Progetti' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'I tuoi progetti' }),
  ).toBeVisible();
  const resources = await (
    await page.request.get(`/api/v1/projects/${project.id}/documents`)
  ).json();
  expect(resources.map((item: { title: string }) => item.title)).toContain(
    'Immediate navigation',
  );
});

test('canvas gestures preserve zoom coordinates, circle proportions and one-step undo', async ({
  page,
}) => {
  await enter(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: 'Nuovo schema', exact: true }).click();
  const canvas = page.getByRole('region', { name: 'Canvas Schema' });
  await page.locator('.react-flow__controls-zoomin').click();
  await page.locator('.react-flow__controls-zoomin').click();
  const catalog = page.getByRole('complementary', {
    name: 'Elementi Schema',
  });
  await catalog
    .getByRole('button', { name: 'Cerchio con testo', exact: true })
    .dragTo(canvas, { targetPosition: { x: 260, y: 240 } });
  const circle = page.locator('.react-flow__node-shape');
  await expect(circle).toHaveCount(1);
  const canvasBox = (await canvas.boundingBox())!;
  const circleBox = (await circle.boundingBox())!;
  expect(
    Math.abs(circleBox.x + circleBox.width / 2 - canvasBox.x - 260),
  ).toBeLessThan(3);
  expect(
    Math.abs(circleBox.y + circleBox.height / 2 - canvasBox.y - 240),
  ).toBeLessThan(3);
  await circle.click();
  const handle = circle.locator(
    '.react-flow__resize-control.handle.bottom.right',
  );
  const corner = (await handle.boundingBox())!;
  await page.mouse.move(
    corner.x + corner.width / 2,
    corner.y + corner.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(corner.x + 60, corner.y + 35, { steps: 5 });
  await page.mouse.up();
  const resized = (await circle.boundingBox())!;
  expect(resized.width).toBeGreaterThan(circleBox.width);
  expect(Math.abs(resized.width - resized.height)).toBeLessThan(1);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect
    .poll(async () => Math.round((await circle.boundingBox())!.width))
    .toBe(Math.round(circleBox.width));
  await circle.focus();
  await page.keyboard.press('Enter');
  await page
    .getByRole('textbox', { name: 'Testo elemento' })
    .fill('Keyboard circle');
  await page.getByRole('textbox', { name: 'Testo elemento' }).press('Escape');
  const beforeMove = (await circle.boundingBox())!;
  await page.mouse.move(
    beforeMove.x + beforeMove.width / 2,
    beforeMove.y + beforeMove.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    beforeMove.x + beforeMove.width / 2 + 80,
    beforeMove.y + beforeMove.height / 2 + 50,
    { steps: 5 },
  );
  await page.mouse.up();
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect
    .poll(async () => Math.round((await circle.boundingBox())!.x))
    .toBe(Math.round(beforeMove.x));
  for (const label of [
    'Testo semplice',
    'Rettangolo con testo',
    'Rombo con testo',
    'Freccia dritta',
    'Freccia curva',
    'Linea dritta',
    'Linea curva',
    'Parentesi quadra',
    'Parentesi graffa',
  ])
    await catalog.getByRole('button', { name: label, exact: true }).click();
  await expect(page.locator('.react-flow__node-shape')).toHaveCount(6);
  await expect(page.locator('.react-flow__edge')).toHaveCount(4);
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await expect(
    page.getByRole('button', { name: 'Nuovo schema', exact: true }),
  ).toBeFocused();
  expect(errors).toEqual([]);
});

test('notebook modes guard edits and navigation, with mixed and box selection undo', async ({
  page,
}) => {
  const project = await enter(page);
  await page.request.post(`/api/v1/projects/${project.id}/diagrams`, {
    data: {
      title: 'Modes',
      definition: {
        version: 1,
        shapes: [
          {
            id: 'a',
            kind: 'rectangle',
            x: 100,
            y: 100,
            width: 120,
            height: 80,
            text: 'First',
          },
          {
            id: 'b',
            kind: 'rectangle',
            x: 330,
            y: 100,
            width: 120,
            height: 80,
            text: 'Second',
          },
        ],
        connections: [
          {
            id: 'edge',
            kind: 'line',
            start: { x: 130, y: 330 },
            end: { x: 430, y: 330 },
            control: { x: 280, y: 330 },
          },
        ],
      },
    },
  });
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: /Modes Modificato/ }).click();
  const canvas = page.getByRole('region', { name: 'Canvas Schema' });
  const nodes = page.locator('.react-flow__node-shape');
  const viewport = page.locator('.react-flow__viewport');
  await expect(nodes).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Adatta alla vista', exact: true })
    .click();
  await page.waitForTimeout(350);
  await nodes.first().click();
  // A horizontal SVG path has a zero-height geometric box, despite its hit stroke.
  const edge = (await page
    .locator('.react-flow__edge-interaction')
    .boundingBox())!;
  await page.keyboard.down('Control');
  await page.mouse.click(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.keyboard.up('Control');
  await expect(page.getByRole('region', { name: 'Menu elemento' })).toHaveCount(
    0,
  );
  await canvas.focus();
  await page.keyboard.press('Delete');
  await expect(nodes).toHaveCount(1);
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect(nodes).toHaveCount(2);
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  const transform = await viewport.getAttribute('style');
  await page
    .getByRole('button', { name: 'Blocca modifiche', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Annulla', exact: true }),
  ).toBeDisabled();
  await canvas.focus();
  for (const key of [
    'Delete',
    'Backspace',
    'Control+z',
    'Control+y',
    'ArrowRight',
  ])
    await page.keyboard.press(key);
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width - 40,
    bounds.y + bounds.height - 90,
  );
  await page.mouse.wheel(0, 250);
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width - 140,
    bounds.y + bounds.height - 140,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect(viewport).toHaveAttribute('style', transform!);
  await expect(nodes).toHaveCount(2);
  await page.getByRole('button', { name: 'Mano', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Mano', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Rettangolo con testo', exact: true }),
  ).toBeDisabled();
  await canvas.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  await expect(nodes).toHaveCount(2);
  await page.getByRole('button', { name: 'Aumenta zoom', exact: true }).click();
  await expect(viewport).not.toHaveAttribute('style', transform!);
  await page.getByRole('button', { name: 'Seleziona', exact: true }).click();
  await page
    .getByRole('button', { name: 'Adatta alla vista', exact: true })
    .click();
  await page.waitForTimeout(350);
  const first = (await nodes.first().boundingBox())!;
  const last = (await nodes.last().boundingBox())!;
  await page.mouse.move(first.x - 15, first.y - 15);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width + 15, last.y + last.height + 15, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(page.locator('.react-flow__node-shape.selected')).toHaveCount(2);
  await canvas.focus();
  await page.keyboard.press('Backspace');
  await expect(nodes).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(nodes).toHaveCount(2);
});

test('Docs accepts plain text, rejects disguised files, and fills the page in reading mode', async ({
  page,
}) => {
  const project = await enter(page);
  const upload = page.locator('input[type=file]');
  const invalid = {
    name: 'Notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('%PDF-1.7'),
  };
  await upload.setInputFiles(invalid);
  await expect(page.getByRole('alert')).toContainText('formato diverso');
  expect(
    await (
      await page.request.get(`/api/v1/projects/${project.id}/documents`)
    ).json(),
  ).toEqual([]);
  await upload.setInputFiles(invalid);
  await expect(page.getByRole('alert')).toContainText('formato diverso');
  await upload.setInputFiles({
    ...invalid,
    buffer: Buffer.from('Plain Unicode text 🧪'),
  });
  await expect(
    page.getByRole('textbox', { name: 'Corpo documento' }),
  ).toContainText('Plain Unicode text 🧪');
  const sheet = (await page.locator('.document-sheet').boundingBox())!;
  const content = (await page.locator('.knowledge-content').boundingBox())!;
  expect(Math.abs(sheet.width - content.width)).toBeLessThan(2);
  await page.getByRole('button', { name: 'Passa alla lettura' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Corpo documento' }),
  ).toHaveAttribute('contenteditable', 'false');
  await expect(
    page.getByRole('button', { name: 'Passa alla modifica' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Passa alla modifica' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Corpo documento' }),
  ).toHaveAttribute('contenteditable', 'true');
});

test('marquee selects visible curves and text and moves mixed groups with attachments and one undo', async ({
  page,
}) => {
  const project = await enter(page);
  const response = await page.request.post(
    `/api/v1/projects/${project.id}/diagrams`,
    {
      data: {
        title: 'Mixed geometry',
        definition: {
          version: 3,
          shapes: [
            {
              id: 'text',
              kind: 'text',
              x: 100,
              y: 200,
              width: 100,
              height: 60,
              text: 'Note',
            },
            {
              id: 'box',
              kind: 'rectangle',
              x: 300,
              y: 200,
              width: 100,
              height: 60,
              text: 'Move',
            },
            {
              id: 'fixed',
              kind: 'rectangle',
              x: 600,
              y: 200,
              width: 100,
              height: 60,
              text: 'Stay',
            },
          ],
          connections: [
            {
              id: 'curve',
              kind: 'curved-arrow',
              start: { x: 120, y: 450 },
              end: { x: 380, y: 450 },
              control: { x: 250, y: 130 },
            },
            {
              id: 'attached',
              kind: 'line',
              start: { shapeId: 'box', port: 'right' },
              end: { shapeId: 'fixed', port: 'left' },
              control: { x: 500, y: 230 },
            },
          ],
        },
      },
    },
  );
  expect(response.status()).toBe(201);
  const initial = await response.json();
  const read = async () =>
    (await (await page.request.get(`/api/v1/diagrams/${initial.id}`)).json())
      .definition;
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: /Mixed geometry Modificato/ }).click();
  await page
    .getByRole('button', { name: 'Adatta alla vista', exact: true })
    .click();
  await page.waitForTimeout(350);
  const viewport = page.locator('.react-flow__viewport');
  const point = async (x: number, y: number) =>
    viewport.evaluate(
      (element, point) => {
        const matrix = new DOMMatrix(getComputedStyle(element).transform);
        const rect = element.closest('.react-flow')!.getBoundingClientRect();
        return {
          x: rect.left + matrix.e + point.x * matrix.a,
          y: rect.top + matrix.f + point.y * matrix.d,
        };
      },
      { x, y },
    );
  const marquee = async (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  };
  // Curve endpoints and its control lie outside this rectangle; the visible arch crosses it.
  await marquee(await point(80, 190), await point(520, 310));
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(2);
  const from = await point(150, 230),
    to = await point(190, 260);
  await marquee(from, to);
  await expect.poll(async () => (await read()).shapes[0].x).toBeCloseTo(140, 0);
  let moved = await read();
  expect(moved.shapes[1].x).toBeCloseTo(340, 0);
  expect(moved.shapes[2]).toEqual(initial.definition.shapes[2]);
  expect(moved.connections[1].start).toEqual({ shapeId: 'box', port: 'right' });
  expect(moved.connections[1].end).toEqual({ shapeId: 'fixed', port: 'left' });
  expect(moved.connections[0].start.x).toBeCloseTo(160, 0);
  expect(moved.connections[0].control.x).toBeCloseTo(290, 0);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect.poll(read).toEqual(initial.definition);
  await page.getByRole('button', { name: 'Ripeti', exact: true }).click();
  await expect.poll(read).toEqual(moved);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect.poll(read).toEqual(initial.definition);
  // Starting on a selected connection moves the same mixed group.
  await marquee(await point(500, 230), await point(520, 250));
  await expect.poll(async () => (await read()).shapes[0].x).toBeCloseTo(120, 0);
  expect((await read()).shapes[2]).toEqual(initial.definition.shapes[2]);
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  await expect.poll(read).toEqual(initial.definition);
  // Select the curve alone and drag its body, preserving both shapes and its curvature.
  await marquee(await point(230, 280), await point(270, 300));
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1);
  await marquee(await point(250, 290), await point(280, 310));
  await expect
    .poll(async () => (await read()).connections[0].control.x)
    .toBeCloseTo(280, 0);
  moved = await read();
  expect(moved.shapes).toEqual(initial.definition.shapes);
  await page.getByRole('button', { name: 'Torna alla raccolta' }).click();
  await page.getByRole('button', { name: /Mixed geometry Modificato/ }).click();
  expect(await read()).toEqual(moved);
  for (const mode of ['Seleziona', 'Mano']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    const before = await viewport.getAttribute('style');
    const bounds = (await page.locator('.react-flow').boundingBox())!;
    await page.mouse.move(
      bounds.x + bounds.width - 50,
      bounds.y + bounds.height - 100,
    );
    await page.mouse.wheel(0, -200);
    await expect(viewport).not.toHaveAttribute('style', before!);
    const zoomed = await viewport.getAttribute('style');
    await page.mouse.wheel(0, 200);
    await expect(viewport).not.toHaveAttribute('style', zoomed!);
  }
});
