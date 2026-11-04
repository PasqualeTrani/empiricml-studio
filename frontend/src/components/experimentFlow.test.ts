import { expect, it, vi } from 'vitest';
import {
  experimentFlow,
  previewExperimentPositions,
  reorderDestination,
  STAGE_X,
  type CanvasController,
} from './experimentFlow';
import { emptyConfiguration } from '../hooks/usePipelineEditor';
import { toComposition } from '../hooks/experimentComposition';
import type { PipelineEditor } from './CanvasCatalog';
import { experimentIcons } from './ExperimentIcon';
import { experimentLabel } from './experimentLabels';

function graph() {
  const config = {
    ...emptyConfiguration(),
    features: [' x ', 'long'.repeat(100)],
    steps: [
      {
        id: 'one',
        transformer: 'StandardScaler',
        parameters: { features: [' x '], suffix: '_scaled' },
      },
      { id: 'two', transformer: 'StandardScaler', parameters: {} },
    ],
    algorithms: [{ id: 'model', kind: 'baseline' }],
    targetTransforms: ['Log1pTarget', 'SquareTarget'],
  };
  const editor = {
    config,
    generated: () => [],
    schemaStatus: () => 'Ready',
  } as unknown as PipelineEditor;
  const canvas = {
    featureOrder: config.features,
    openCatalog: vi.fn(),
    setEditing: vi.fn(),
  } as unknown as CanvasController;
  return experimentFlow(editor, canvas);
}

it('places the four categories in centered horizontal columns with single stage arrows', () => {
  const { nodes, edges } = graph();
  expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
  for (const node of nodes) {
    expect(node.position.x).toBe(STAGE_X[node.data.kind]);
    expect(node.draggable).toBe(true);
  }
  const targets = nodes.filter((node) => node.data.kind === 'target');
  expect(targets).toHaveLength(2);
  expect(edges.map((edge) => edge.id)).toEqual([
    'stage:transformer->feature',
    'stage:feature->model',
    'stage:model->target',
  ]);
  expect(
    edges.some(
      (edge) =>
        edge.source.startsWith('transformer:') &&
        edge.target.startsWith('transformer:'),
    ),
  ).toBe(false);
  expect(nodes.find((node) => node.id === 'feature: x ')?.data.name).toBe(
    ' x ',
  );
  expect(
    nodes.find((node) => node.data.name === 'long'.repeat(100))?.initialHeight,
  ).toBeGreaterThan(200);
  const firstStep = nodes.find((node) => node.id === 'transformer:one')!;
  expect(firstStep.data.tooltip).toEqual({
    title: 'Standard Scaler',
    category: 'Passaggio 1',
    error: undefined,
    rows: [
      { label: 'Stato schema', value: 'Ready' },
      { label: 'features', value: ' x ' },
      { label: 'suffix', value: '_scaled' },
    ],
  });
});

it('uses initial flow slots, live-shifts sibling positions and rejects positions outside the dragged group', () => {
  const { nodes } = graph();
  const first = nodes.find((node) => node.id === 'transformer:one')!;
  const second = nodes.find((node) => node.id === 'transformer:two')!;
  expect(
    reorderDestination(nodes, second, {
      x: first.position.x + 80,
      y: first.position.y + 40,
    }),
  ).toBe(0);
  expect(
    reorderDestination(nodes, second, { x: 350, y: first.position.y }),
  ).toBeNull();
  expect(
    reorderDestination(nodes, second, { x: 80, y: first.position.y - 120 }),
  ).toBeNull();

  const dragPoint = { x: first.position.x + 12, y: first.position.y + 10 };
  const live = previewExperimentPositions(nodes, {
    id: second.id,
    to: 0,
    keyboard: false,
    point: dragPoint,
  });
  expect(live[second.id]).toEqual(dragPoint);
  expect(live[first.id]).toEqual(second.position);
});

it('keeps standalone text SVGs identical to accessible labels with uniform character height', () => {
  const sources = import.meta.glob('../assets/experiment/*.svg', {
    eager: true,
    query: '?raw',
    import: 'default',
  }) as Record<string, string>;
  for (const name of Object.keys(experimentIcons).filter(
    (name) => !name.startsWith('Category'),
  )) {
    const aliases: Record<string, string> = {
      'Baseline native': 'Baseline',
      'Nessuna trasformazione': 'OriginalTarget',
      SVR: 'SVM',
      SVC: 'SVM',
    };
    const file = aliases[name] || name;
    const svg = sources[`../assets/experiment/${file}.svg`];
    expect(svg).toContain(`>${experimentLabel(name)}</title>`);
    expect(svg).not.toMatch(/<(rect|circle|image|script|foreignObject)\b/);
  }
});

it('keeps an empty composition visually empty, including the implicit original target', () => {
  const editor = {
    config: toComposition(emptyConfiguration()),
  } as unknown as PipelineEditor;
  const canvas = { featureOrder: [] } as unknown as CanvasController;
  expect(experimentFlow(editor, canvas)).toEqual({ nodes: [], edges: [] });
});
