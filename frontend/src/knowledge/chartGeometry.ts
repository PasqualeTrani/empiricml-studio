import type { ChartAsset, ChartPoint, ChartSeries } from './chartTypes';
export const displayValue = (value: unknown) =>
  value === null || value === undefined ? '—' : String(value);
function numericX(x: ChartPoint['x']) {
  if (typeof x === 'number') return x;
  if (x === null) return NaN;
  return Date.parse(/^\d\d:\d\d:/.test(x) ? `1970-01-01T${x}Z` : x);
}
function plotSeries(asset: ChartAsset): ChartSeries[] {
  if (asset.chart.kind !== 'histogram') return asset.snapshot.series || [];
  return [
    {
      name: 'Frequenza',
      points: (asset.snapshot.bins || []).map((bin) => ({
        x: `${bin.start} – ${bin.end}`,
        y: bin.count,
      })),
    },
  ];
}
function extent(values: number[], zero: boolean): [number, number] {
  let min = Math.min(...values),
    max = Math.max(...values);
  if (zero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (min === max) {
    const padding = Math.max(Math.abs(min) * 0.05, 0.5);
    min = Number.isFinite(min - padding) ? min - padding : min;
    max = Number.isFinite(max + padding) ? max + padding : max;
  }
  return [min, max];
}
export function chartGeometry(asset: ChartAsset) {
  const series = plotSeries(asset);
  const bars = ['bar', 'histogram'].includes(asset.chart.kind);
  const points = series.flatMap((item, seriesIndex) =>
    item.points
      .filter((point) => point.x !== null && point.y !== null)
      .map((point) => ({ ...point, name: item.name, seriesIndex })),
  );
  const categories = [...new Set(points.map((point) => String(point.x)))];
  const [minX, maxX] = bars
    ? [0, categories.length]
    : extent(
        points.map((point) => numericX(point.x)),
        false,
      );
  const [minY, maxY] = extent(
    points.map((point) => point.y!),
    bars,
  );
  const x = (point: ChartPoint) =>
    bars
      ? 55 +
        ((categories.indexOf(String(point.x)) + 0.5) * 510) / categories.length
      : 55 + ((numericX(point.x) / 2 - minX / 2) / (maxX / 2 - minX / 2)) * 510;
  const y = (value: number) =>
    270 - ((value / 2 - minY / 2) / (maxY / 2 - minY / 2)) * 245;
  const sortedX = bars
    ? categories
    : points
        .slice()
        .sort((a, b) => numericX(a.x) - numericX(b.x))
        .map((point) => displayValue(point.x));
  return {
    series,
    bars,
    points,
    minY,
    maxY,
    x,
    y,
    firstX: sortedX[0],
    lastX: sortedX.at(-1),
    barWidth: (510 / categories.length / series.length) * 0.8,
  };
}
export type PlotGeometry = ReturnType<typeof chartGeometry>;
export function linePath(points: ChartPoint[], geometry: PlotGeometry) {
  let connected = false;
  return points
    .map((point) => {
      if (point.x === null || point.y === null) {
        connected = false;
        return '';
      }
      const command = connected ? 'L' : 'M';
      connected = true;
      return `${command}${geometry.x(point)},${geometry.y(point.y)}`;
    })
    .join(' ');
}
