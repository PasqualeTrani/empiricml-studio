import { expect, test, type Page } from './test';

async function openFlow(page: Page, count = 3) {
  await page.goto('/');
  await page
    .locator('.project-card')
    .filter({ hasText: 'Canvas annotations verification' })
    .click();
  await page.getByRole('button', { name: /^ETL/ }).click();
  await page
    .locator('.resource-table:visible tbody tr')
    .filter({ hasText: 'Annotated draft' })
    .click();
  await expect(page.locator('.etl-diagram-node')).toHaveCount(count);
}

test('annotations persist, follow live reorder and group translation, and keep selection separate', async ({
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
    await expect(
      page.locator('[role=dialog]:not(.resource-window)'),
    ).toBeVisible();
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
    await expect(
      page.getByRole('switch', { name: 'Disposizione verticale' }),
    ).toHaveCount(0);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    const viewportBeforeMove = await viewport.getAttribute('style');
    const groupBefore = await source.boundingBox();
    const noteBeforeMove = await shape.boundingBox();
    const secondBeforeMove = await second.boundingBox();
    await page.mouse.move(groupBefore!.x + 70, groupBefore!.y + 40);
    await page.mouse.down();
    await page.mouse.move(groupBefore!.x + 150, groupBefore!.y + 85, {
      steps: 16,
    });
    await expect
      .poll(async () => (await second.boundingBox())!.x)
      .toBeGreaterThan(secondBeforeMove!.x + 60);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect
      .poll(async () =>
        Math.abs((await source.boundingBox())!.x - groupBefore!.x),
      )
      .toBeLessThan(1);
    await page.mouse.move(groupBefore!.x + 70, groupBefore!.y + 40);
    await page.mouse.down();
    await page.mouse.move(groupBefore!.x + 150, groupBefore!.y + 85, {
      steps: 16,
    });
    await page.mouse.up();
    await expect(viewport).toHaveAttribute('style', viewportBeforeMove!);
    await expect
      .poll(async () => (await shape.boundingBox())!.x)
      .toBeGreaterThan(noteBeforeMove!.x + 60);
    await page
      .getByRole('button', { name: 'Annotazioni', exact: true })
      .click();
    const tools = page.locator('.etl-annotation-tools');
    await expect(tools.locator('.diagram-history')).toHaveCount(0);
    await expect(
      canvas.locator('.diagram-toolbar, .diagram-inspector, .diagram-history'),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Mano', exact: true }).click();
    await expect(canvas.locator('[data-id="source"]')).not.toHaveClass(
      /draggable/,
    );
    await page.getByRole('button', { name: 'Blocca modifiche' }).click();
    await expect(canvas.locator('[data-id="source"]')).not.toHaveClass(
      /draggable/,
    );
    await page.getByRole('button', { name: 'Seleziona', exact: true }).click();
    await source.focus();
    await source.press('Alt+ArrowDown');
    await expect(viewport).toHaveAttribute('style', viewportBeforeMove!);
    const positionsBeforeSave = await canvasPositions(page);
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
    await expect
      .poll(async () => {
        const positions = await canvasPositions(page);
        return ['source', 'first', 'second'].map((id) => positions[id]);
      })
      .toEqual(
        ['source', 'first', 'second'].map((id) => positionsBeforeSave[id]),
      );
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
    ).toHaveCount(0);
    expect(saved.layout.flowOrigins.source.x).toBeGreaterThan(0);
    expect(saved.layout.flowOrigins.source.y).toBeGreaterThan(24);
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});

async function canvasPositions(page: Page) {
  return page.locator('.etl-diagram .react-flow__node').evaluateAll((nodes) =>
    Object.fromEntries(
      nodes.map((node) => {
        const transform = new DOMMatrix(getComputedStyle(node).transform);
        return [
          node.getAttribute('data-id')!,
          { x: transform.m41, y: transform.m42 },
        ];
      }),
    ),
  );
}

test('nested sources and merges move one component at zoom with mixed annotation selection', async ({
  page,
}) => {
  const project = await (
    await page.request.post('/api/v1/projects', {
      data: { name: 'Canvas annotations verification' },
    })
  ).json();
  const ids = ['a', 'b', 'c', 'join', 'append', 'sort', 'other'];
  const definition = {
    version: 2,
    nodes: ids.map((id) => ({
      id,
      label: id,
      configured: false,
      operation:
        id === 'join'
          ? 'join'
          : id === 'append'
            ? 'union'
            : id === 'sort'
              ? 'sort'
              : 'extract',
      parameters: {},
      position: { x: 0, y: 0 },
    })),
    edges: [
      ['a', 'join'],
      ['b', 'join'],
      ['join', 'append'],
      ['c', 'append'],
      ['append', 'sort'],
    ].map(([source, target], i) => ({
      id: String(i),
      source,
      target,
      port: i === 0 ? 'left' : i === 1 ? 'right' : 'input',
    })),
    annotations: {
      shapes: [
        {
          id: 'free',
          kind: 'rectangle',
          x: 500,
          y: 480,
          width: 100,
          height: 80,
          text: 'Free note',
        },
        {
          id: 'attached',
          kind: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 80,
          text: 'Attached note',
          association: { nodeId: 'sort', offset: { x: 30, y: 120 } },
        },
      ],
      connections: [],
    },
    output: null,
  };
  const etl = await (
    await page.request.post(`/api/v1/projects/${project.id}/etls`, {
      data: { name: 'Annotated draft', definition },
    })
  ).json();
  try {
    await page.setViewportSize({ width: 1000, height: 700 });
    await openFlow(page, ids.length);
    await expect(page.getByText(/Unisci i dataflow prima/)).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Annotazioni', exact: true })
      .click();
    const canvas = page.locator('.etl-diagram');
    const viewport = canvas.locator('.react-flow__viewport');
    await canvas.getByRole('button', { name: 'Zoom Out' }).click();
    await page.waitForTimeout(250);
    for (const id of ['a', 'join', 'append']) {
      await canvas
        .locator('.react-flow__pane')
        .click({ position: { x: 10, y: 10 } });
      const origin = canvas.locator(`[data-id="${id}"] .etl-diagram-node`);
      await origin.click();
      await canvas
        .locator('[data-id="free"] .knowledge-shape')
        .click({ modifiers: ['Shift'] });
      await expect(canvas.locator('[data-id="free"]')).toHaveClass(/selected/);
      const before = await canvasPositions(page);
      const viewBefore = await viewport.getAttribute('style');
      // Finish scrolling before taking coordinates for the manual drag.
      await origin.evaluate((node) =>
        node.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      const bounds = await origin.boundingBox();
      await page.mouse.move(
        bounds!.x + bounds!.width / 2,
        bounds!.y + bounds!.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        bounds!.x + bounds!.width / 2 + 25,
        bounds!.y + bounds!.height / 2 + 15,
        { steps: 12 },
      );
      await page.mouse.up();
      await expect(viewport).toHaveAttribute('style', viewBefore!);
      const after = await canvasPositions(page);
      const delta = {
        x: after[id].x - before[id].x,
        y: after[id].y - before[id].y,
      };
      expect(delta.x).toBeGreaterThan(25);
      for (const key of [...ids, 'attached', 'free']) {
        const offset = ['other', 'free'].includes(key) ? { x: 0, y: 0 } : delta;
        expect(after[key].x).toBeCloseTo(before[key].x + offset.x, 1);
        expect(after[key].y).toBeCloseTo(before[key].y + offset.y, 1);
      }
    }
    const keyboardBefore = await canvasPositions(page);
    await canvas
      .locator('[data-id="a"] .etl-diagram-node')
      .press('Alt+ArrowRight');
    const keyboardAfter = await canvasPositions(page);
    for (const key of [...ids, 'attached', 'free']) {
      const offset = ['other', 'free'].includes(key) ? 0 : 24;
      expect(keyboardAfter[key].x).toBeCloseTo(
        keyboardBefore[key].x + offset,
        1,
      );
      expect(keyboardAfter[key].y).toBeCloseTo(keyboardBefore[key].y, 1);
    }
    await page.setViewportSize({ width: 1000, height: 600 });
    await expect(page.locator('.etl-annotation-tools')).toBeVisible();
    const tools = await page.locator('.etl-annotation-tools').boundingBox();
    const diagram = await canvas.boundingBox();
    expect(tools!.y + tools!.height).toBeLessThanOrEqual(diagram!.y);
    await page.getByRole('button', { name: 'Salva bozza' }).click();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/v1/etls/${etl.id}`)).json())
            .definition.layout?.flowOrigins.a.x,
      )
      .toBeGreaterThan(0);
    const saved = (
      await (await page.request.get(`/api/v1/etls/${etl.id}`)).json()
    ).definition;
    expect(saved.edges).toEqual(definition.edges);
    expect(
      saved.annotations.shapes.find(
        (shape: { id: string }) => shape.id === 'free',
      ),
    ).toMatchObject(definition.annotations.shapes[0]);
  } finally {
    await page.request.delete(`/api/v1/records/${project.id}`);
  }
});
