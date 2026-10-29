import { useState } from 'react';
import type { Shape } from './types';
import type { ChartAsset } from './chartTypes';
import type { useDiagramCanvas } from './useDiagramCanvas';

export function useNotebookCharts(state: ReturnType<typeof useDiagramCanvas>) {
  const [chart, setChart] = useState<{ shape?: Shape } | null>(null);
  function insertChart(asset: ChartAsset) {
    const bounds = state.canvas.current!.getBoundingClientRect();
    const center = state.flow.screenToFlowPosition({
      x: bounds.x + bounds.width / 2,
      y: bounds.y + bounds.height / 2,
    });
    const shape: Shape = chart?.shape
      ? { ...chart.shape, snapshotId: asset.id, text: asset.chart.title }
      : {
          id: crypto.randomUUID(),
          kind: 'chart',
          snapshotId: asset.id,
          text: asset.chart.title,
          x: center.x - 280,
          y: center.y - 210,
          width: 560,
          height: 420,
          color: state.color,
          orientation: 0,
        };
    const current = state.history.current();
    state.history.change({
      ...current,
      version: 2,
      shapes: chart?.shape
        ? current.shapes.map((item) => (item.id === shape.id ? shape : item))
        : [...current.shapes, shape],
    });
    state.setSelected(new Set([shape.id]));
    state.setTool('select');
    setChart(null);
  }
  return { chart, setChart, insertChart };
}
