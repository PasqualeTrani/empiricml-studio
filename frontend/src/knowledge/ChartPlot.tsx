import { useState } from 'react';
import { COLORS } from './types';
import type { ChartAsset } from './chartTypes';
import {
  chartGeometry,
  displayValue,
  linePath,
  type PlotGeometry,
} from './chartGeometry';

export function ChartPlot({ asset }: { asset: ChartAsset }) {
  const [active, setActive] = useState<number | null>(null);
  const geometry = chartGeometry(asset);
  const { points, series } = geometry;
  if (!points.length) return <p>Nessun valore rappresentabile.</p>;
  const focused =
    active === null ? null : points[Math.min(active, points.length - 1)];
  return (
    <div className="chart-plot nodrag nopan">
      <svg
        viewBox="0 0 600 315"
        role="img"
        aria-label={`${asset.chart.title}. ${points.length} valori. Usa le frecce per consultarli.`}
        tabIndex={0}
        onFocus={() => setActive((value) => value ?? 0)}
        onKeyDown={(event) =>
          selectPoint(event, active, points.length, setActive)
        }
      >
        <PlotAxes geometry={geometry} />
        {asset.chart.kind === 'trend' &&
          series.map((item, index) => (
            <path
              key={index}
              d={linePath(item.points, geometry)}
              stroke={COLORS[index % COLORS.length]}
              fill="none"
              strokeWidth="2"
            />
          ))}
        <PlotMarks geometry={geometry} active={active} onSelect={setActive} />
      </svg>
      {series.length > 1 && (
        <ul className="chart-legend">
          {series.map((item, index) => (
            <li key={index}>
              <span style={{ background: COLORS[index % COLORS.length] }} />
              {item.name}
            </li>
          ))}
        </ul>
      )}
      <output aria-live="polite">
        {focused
          ? `${focused.name}: ${displayValue(focused.x)} → ${displayValue(focused.y)}`
          : 'Passa sui valori o usa le frecce da tastiera.'}
      </output>
    </div>
  );
}
function PlotAxes({ geometry }: { geometry: PlotGeometry }) {
  const { minY, maxY, firstX, lastX } = geometry;
  return (
    <>
      <path d="M55 20V270H575" stroke="currentColor" fill="none" />
      <text x="50" y="25" textAnchor="end">
        {Number(maxY.toPrecision(4)).toString()}
      </text>
      <text x="50" y="270" textAnchor="end">
        {Number(minY.toPrecision(4)).toString()}
      </text>
      <text x="55" y="300">
        {firstX}
      </text>
      <text x="570" y="300" textAnchor="end">
        {lastX}
      </text>
    </>
  );
}
function PlotMarks({
  geometry,
  active,
  onSelect,
}: {
  geometry: PlotGeometry;
  active: number | null;
  onSelect: (index: number) => void;
}) {
  const { points, bars, x, y, barWidth, series } = geometry;
  return points.map((point, index) => {
    const color = COLORS[point.seriesIndex % COLORS.length];
    const label = `${point.name}: ${displayValue(point.x)} → ${displayValue(point.y)}`;
    if (bars)
      return (
        <rect
          key={index}
          x={
            x(point) -
            (barWidth * series.length) / 2 +
            barWidth * point.seriesIndex
          }
          y={Math.min(y(point.y!), y(0))}
          width={barWidth}
          height={Math.max(1, Math.abs(y(point.y!) - y(0)))}
          fill={color}
          stroke={index === active ? 'white' : 'none'}
          onMouseEnter={() => onSelect(index)}
        >
          <title>{label}</title>
        </rect>
      );
    return (
      <circle
        key={index}
        cx={x(point)}
        cy={y(point.y!)}
        r={index === active ? 5 : 3}
        fill={color}
        onMouseEnter={() => onSelect(index)}
      >
        <title>{label}</title>
      </circle>
    );
  });
}
function selectPoint(
  event: React.KeyboardEvent,
  active: number | null,
  count: number,
  onSelect: (index: number) => void,
) {
  if (
    ![
      'ArrowRight',
      'ArrowDown',
      'ArrowLeft',
      'ArrowUp',
      'Home',
      'End',
    ].includes(event.key)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  const delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
  onSelect(
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? count - 1
        : ((active ?? 0) + delta + count) % count,
  );
}
