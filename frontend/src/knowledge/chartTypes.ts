import type { EtlDefinition } from '../etl/types';
export type ChartKind = 'trend' | 'bar' | 'scatter' | 'histogram' | 'table';
export type ChartConfig = {
  kind: ChartKind;
  title: string;
  x: string | null;
  y: string[];
  group: string | null;
  columns: string[];
  bins: number;
};
export type ChartPoint = { x: number | string | null; y: number | null };
export type ChartSeries = { name: string; points: ChartPoint[] };
export type ChartSnapshot = {
  series?: ChartSeries[];
  bins?: { start: number; end: number; count: number }[];
  columns?: string[];
  rows?: Record<string, unknown>[];
  missing: number;
};
export type ChartAsset = {
  id: string;
  definition: EtlDefinition;
  chart: ChartConfig;
  snapshot: ChartSnapshot;
  inputVersions: Record<string, string>;
  generatedAt: string;
};
export const CHART_KINDS: [ChartKind, string][] = [
  ['trend', 'Trend'],
  ['bar', 'Barre'],
  ['scatter', 'Scatter plot'],
  ['histogram', 'Istogramma'],
  ['table', 'Tabella/Pivot'],
];
export const EMPTY_CHART: ChartConfig = {
  kind: 'trend',
  title: 'Grafico',
  x: null,
  y: [],
  group: null,
  columns: [],
  bins: 20,
};
