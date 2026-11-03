import { expect, it, vi } from 'vitest';
import {
  experimentFlow,
  reorderDestination,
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
      { id: 'one', transformer: 'StandardScaler', parameters: {} },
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
it('derives stable identities, separates target alternatives and accommodates long features', () => {
  const { nodes, edges } = graph();
  expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
  const targets = nodes.filter((node) => node.data.kind === 'target');
  expect(targets).toHaveLength(2);
  expect(
    edges
      .filter((edge) => edge.source.startsWith('target:'))
      .map((edge) => edge.target),
  ).toEqual(['model:model', 'model:model']);
  expect(nodes.find((node) => node.id === 'feature: x ')?.data.name).toBe(
    ' x ',
  );
  expect(
    nodes.find((node) => node.data.name === 'long'.repeat(100))?.initialHeight,
  ).toBeGreaterThan(200);
});
it('uses initial flow slots and rejects positions outside the dragged group', () => {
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
  expect(reorderDestination(nodes, second, { x: 80, y: -30 })).toBeNull();
});
it('keeps standalone text SVGs identical to accessible labels', () => {
  for (const name of Object.keys(experimentIcons).filter(
    (name) => !name.startsWith('Category'),
  )) {
    const aliases: Record<string, string> = {
      'Baseline native': 'Baseline',
      'Nessuna trasformazione': 'OriginalTarget',
      SVR: 'SVM',
      SVC: 'SVM',
    };
    const sources = import.meta.glob('../assets/experiment/*.svg', {
      eager: true,
      query: '?raw',
      import: 'default',
    });
    const svg = sources[`../assets/experiment/${aliases[name] || name}.svg`];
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
