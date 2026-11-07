import type { EChartsCoreOption } from 'echarts/core';
import type { Data, Item, Scalar, Selection } from './types';

const label = (value: Scalar | undefined) =>
  value == null ? '(mancante)' : String(value);

const axis = {
  axisLabel: { color: '#94a3b8' },
  splitLine: { lineStyle: { color: '#334155' } },
};
function baseOptions(item: Item): EChartsCoreOption {
  return {
    animation: false,
    color: [item.color, '#8da0b9', '#d17a90', '#d8bc8a', '#9bb8a5'],
    textStyle: { color: '#cbd5e1' },
    tooltip: {
      trigger: 'item',
      renderMode: 'richText',
      confine: true,
      valueFormatter: (value: unknown) =>
        typeof value === 'number'
          ? value.toLocaleString('it-IT', {
              maximumFractionDigits: item.decimals,
            })
          : String(value ?? '—'),
    },
    grid: { left: 48, right: 20, top: 35, bottom: 48, containLabel: true },
    legend: { textStyle: { color: '#cbd5e1' }, type: 'scroll' },
  };
}

function pieOptions(item: Item, data: Data): EChartsCoreOption {
  const base = baseOptions(item),
    rows = data.rows || [];
  return {
    ...base,
    series: [
      {
        type: 'pie',
        radius: item.kind === 'donut' ? ['40%', '70%'] : '70%',
        data: rows.map((row) => ({
          name: label(row[item.query.dimensions[0]]),
          value: row['value:0'],
        })),
      },
    ],
  };
}

function scatterOptions(item: Item, data: Data): EChartsCoreOption {
  const base = baseOptions(item),
    rows = data.rows || [];

  if (data.density)
    return {
      ...base,
      xAxis: {
        ...axis,
        type: 'category',
        data: Array.from({ length: 100 }, (_, i) => i),
        name: item.query.x,
        axisLabel: {
          formatter: (v: string) =>
            (
              (data.bounds?.[0] || 0) +
              Number(v) * (data.cellSize?.[0] || 1)
            ).toPrecision(3),
        },
      },
      yAxis: {
        ...axis,
        type: 'category',
        data: Array.from({ length: 100 }, (_, i) => i),
        name: item.query.y,
        axisLabel: {
          formatter: (value: string) =>
            (data.bounds![2] + Number(value) * data.cellSize![1]).toPrecision(
              3,
            ),
        },
      },
      visualMap: {
        min: 0,
        max: Math.max(1, ...rows.map((r) => Number(r.count))),
        show: false,
        inRange: { color: ['#172c35', item.color] },
      },
      series: [{ type: 'heatmap', data: rows.map((r) => [r.x, r.y, r.count]) }],
    };
  const categories = new Map(
    [...new Set(rows.map((row) => JSON.stringify(row.series)))].map(
      (value, index) => [value, index],
    ),
  );
  const palette = [item.color, '#8da0b9', '#d17a90', '#d8bc8a', '#9bb8a5'];
  return {
    ...base,
    brush: {
      toolbox: ['rect', 'clear'],
      xAxisIndex: 0,
      yAxisIndex: 0,
      brushMode: 'single',
    },
    xAxis: { ...axis, type: 'value', name: item.query.x },
    yAxis: { ...axis, type: 'value', name: item.query.y },
    series: [
      {
        name: item.query.series,
        type: 'scatter',
        symbolSize: 5,
        data: rows.map((row) => ({
          value: [row.x, row.y, row.series],
          itemStyle: {
            color:
              palette[
                (categories.get(JSON.stringify(row.series)) || 0) %
                  palette.length
              ],
          },
        })),
      },
    ],
  };
}

function matrixOptions(item: Item, data: Data): EChartsCoreOption {
  const base = baseOptions(item),
    rows = data.rows || [];

  const [x, y] =
    item.kind === 'correlation' ? ['x', 'y'] : item.query.dimensions;
  const xs = [...new Set(rows.map((r) => JSON.stringify(r[x])))],
    ys = [...new Set(rows.map((r) => JSON.stringify(r[y])))];
  const measure = item.kind === 'correlation' ? 'value' : 'value:0';
  const values = rows.map((r) => Number(r[measure])).filter(Number.isFinite);
  return {
    ...base,
    xAxis: {
      ...axis,
      type: 'category',
      data: xs.map((value) => label(JSON.parse(value))),
    },
    yAxis: {
      ...axis,
      type: 'category',
      data: ys.map((value) => label(JSON.parse(value))),
    },
    visualMap: {
      min: item.kind === 'correlation' ? -1 : Math.min(0, ...values),
      max: item.kind === 'correlation' ? 1 : Math.max(1, ...values),
      show: false,
      inRange: { color: ['#46546d', '#172c35', item.color] },
    },
    series: [
      {
        type: 'heatmap',
        label: {
          show: item.kind === 'correlation',
          formatter: (p: { value: Scalar[] }) =>
            p.value[2] == null ? '—' : Number(p.value[2]).toFixed(2),
        },
        data: rows.map((r) => [
          xs.indexOf(JSON.stringify(r[x])),
          ys.indexOf(JSON.stringify(r[y])),
          r[measure],
        ]),
      },
    ],
  };
}

function boxOptions(item: Item, data: Data): EChartsCoreOption {
  const base = baseOptions(item),
    rows = data.rows || [];
  return {
    ...base,
    xAxis: {
      ...axis,
      type: 'category',
      data: rows.map((r) =>
        label(
          item.query.dimensions[0] ? r[item.query.dimensions[0]] : item.query.x,
        ),
      ),
    },
    yAxis: { ...axis, type: 'value' },
    series: [
      {
        type: 'boxplot',
        data: rows.map((r) => [r.min, r.q1, r.median, r.q3, r.max]),
      },
    ],
  };
}

function histogramOptions(item: Item, data: Data): EChartsCoreOption {
  const rows = data.rows || [],
    dimension = item.query.dimensions[0];
  const groups = [
    ...new Set(rows.map((row) => JSON.stringify(row[dimension] ?? null))),
  ];
  const bins = [...new Set(rows.map((row) => Number(row.lower)))];
  return {
    ...baseOptions(item),
    xAxis: {
      ...axis,
      type: 'category',
      data: bins.map((value) => value.toPrecision(3)),
    },
    yAxis: { ...axis, type: 'value' },
    series: groups.map((group) => ({
      name: dimension ? group : item.query.x,
      type: 'bar',
      barCategoryGap: 0,
      data: rows
        .filter((row) => JSON.stringify(row[dimension] ?? null) === group)
        .map((row) => ({ value: row.count, source: row })),
    })),
  };
}

function cartesianOptions(item: Item, data: Data): EChartsCoreOption {
  const rows = data.rows || [];
  const dimensions = item.query.dimensions.filter(
    (c) => c !== item.query.series,
  );
  const key = (row: Record<string, Scalar>) =>
    JSON.stringify(dimensions.map((c) => row[c]));
  const keys = [...new Set(rows.map(key))];
  const groups = item.query.series
    ? [...new Set(rows.map((row) => JSON.stringify(row[item.query.series])))]
    : ['null'];
  const indexed = new Map(
    rows.map((row) => [
      JSON.stringify([
        key(row),
        item.query.series ? JSON.stringify(row[item.query.series]) : 'null',
      ]),
      row,
    ]),
  );
  return {
    ...baseOptions(item),
    xAxis: {
      ...axis,
      type: 'category',
      data: keys.map((value) => JSON.parse(value).map(label).join(' · ')),
    },
    yAxis: { ...axis, type: 'value' },
    series: groups.flatMap((group) =>
      item.query.measures.map((measure, index) => ({
        name: [
          item.query.series ? label(JSON.parse(group)) : '',
          measure.column || 'Righe',
          measure.aggregation,
        ]
          .filter(Boolean)
          .join(' · '),
        type: item.kind === 'bar' ? 'bar' : 'line',
        areaStyle: item.kind === 'area' ? {} : undefined,
        connectNulls: false,
        data: keys.map((k) => {
          const source = indexed.get(JSON.stringify([k, group]));
          return { value: source?.[`value:${index}`] ?? null, source };
        }),
      })),
    ),
  };
}

export function chartOptions(item: Item, data: Data): EChartsCoreOption {
  const renderers: Partial<Record<Item['kind'], typeof cartesianOptions>> = {
    pie: pieOptions,
    donut: pieOptions,
    scatter: scatterOptions,
    heatmap: matrixOptions,
    correlation: matrixOptions,
    box: boxOptions,
    histogram: histogramOptions,
  };
  return (renderers[item.kind] || cartesianOptions)(item, data);
}

export function clickSelection(
  item: Item,
  data: Data,
  index: number,
  name: string,
): Selection[] {
  const rule = (
    column: string,
    values: Scalar[],
    op: Selection['filter']['op'] = 'in',
    upperInclusive = true,
  ): Selection => ({
    sourceId: item.id,
    filter: { datasetId: item.datasetId, column, op, values, upperInclusive },
  });
  const row = data.rows?.[index];
  if (
    item.kind === 'correlation' ||
    !row ||
    (item.kind === 'scatter' && !data.density)
  )
    return [];
  if (item.kind === 'histogram')
    return [
      ...item.query.dimensions.map((column) => rule(column, [row[column]])),
      rule(item.query.x, [row.lower, row.upper], 'range', Boolean(row.last)),
    ];
  if (item.kind === 'scatter' && data.density) {
    const [dx, dy] = data.cellSize!;
    const [x0, , y0] = data.bounds!;
    return [
      rule(
        item.query.x,
        [x0 + Number(row.x) * dx, x0 + (Number(row.x) + 1) * dx],
        'range',
        Number(row.x) === 99,
      ),
      rule(
        item.query.y,
        [y0 + Number(row.y) * dy, y0 + (Number(row.y) + 1) * dy],
        'range',
        Number(row.y) === 99,
      ),
    ];
  }
  if (['bar', 'line', 'area'].includes(item.kind)) {
    const dims = item.query.dimensions.filter((c) => c !== item.query.series);
    const matching =
      data.rows?.length === 1
        ? row
        : data.rows?.find(
            (r) => dims.map((c) => label(r[c])).join(' · ') === name,
          );
    return matching ? dims.map((c) => rule(c, [matching[c]])) : [];
  }
  return item.query.dimensions.map((column) => rule(column, [row[column]]));
}
