import { useEffect, useRef } from 'react';
import { init, use as registerCharts, type EChartsType } from 'echarts/core';
import {
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  BoxplotChart,
  HeatmapChart,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  BrushComponent,
  ToolboxComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { chartOptions, clickSelection } from './chartOptions';
import type { Data, Item, Selection, Scalar } from './types';

registerCharts([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  BoxplotChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  BrushComponent,
  ToolboxComponent,
  CanvasRenderer,
]);

export function Chart({
  item,
  data,
  interactive,
  onSelect,
}: {
  item: Item;
  data: Data;
  interactive: boolean;
  onSelect: (selection: Selection[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const current = useRef({ item, data, interactive, onSelect });
  current.current = { item, data, interactive, onSelect };
  useEffect(() => {
    const instance = init(host.current!, undefined, { renderer: 'canvas' });
    chart.current = instance;
    instance.on('click', (params) => handleClick(params, current.current));
    instance.on('brushEnd', (event) => handleBrush(event, current.current));
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    chart.current?.setOption(chartOptions(item, data), {
      notMerge: true,
      lazyUpdate: true,
    });
  }, [item, data]);
  return (
    <div
      ref={host}
      className="dashboard-chart"
      role="img"
      aria-label={item.title}
    />
  );
}

type Interaction = {
  item: Item;
  data: Data;
  interactive: boolean;
  onSelect: (selection: Selection[]) => void;
};
function handleClick(
  params: { data: unknown; dataIndex: number; name: string },
  state: Interaction,
) {
  if (!state.interactive) return;
  const source = (params.data as { source?: Record<string, Scalar> })?.source;
  const data = source ? { ...state.data, rows: [source] } : state.data;
  state.onSelect(
    clickSelection(
      state.item,
      data,
      source ? 0 : params.dataIndex,
      params.name,
    ),
  );
}
function handleBrush(
  event: unknown,
  { item, interactive, onSelect }: Interaction,
) {
  if (!interactive || item.kind !== 'scatter') return;
  const areas =
    (event as { areas?: { coordRange?: number[][] }[] }).areas || [];
  const range = areas[0]?.coordRange;
  const selections: Selection[] = range
    ? [item.query.x, item.query.y].map((column, index) => ({
        sourceId: item.id,
        filter: {
          datasetId: item.datasetId,
          column,
          op: 'range',
          values: range[index],
        },
      }))
    : [];
  onSelect(selections);
}
