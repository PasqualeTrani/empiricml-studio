export type Aggregation =
  | 'rows'
  | 'count'
  | 'distinct'
  | 'sum'
  | 'mean'
  | 'min'
  | 'max'
  | 'median'
  | 'std';
export type Scalar = string | number | boolean | null;
export interface Filter {
  datasetId: string;
  column: string;
  op: 'in' | 'contains' | 'range' | 'missing' | 'present';
  values: Scalar[];
  upperInclusive?: boolean;
}
export interface Formula {
  datasetId: string;
  name: string;
  expression: string;
  kind: 'row' | 'aggregate';
}
export interface Query {
  dimensions: string[];
  measures: { column: string; aggregation: Aggregation }[];
  columns: string[];
  x: string;
  y: string;
  series: string;
  bins: number;
  sort: string;
  descending: boolean;
  search: string;
  offset: number;
  target: number | null;
  direction: 'up' | 'down';
  dateColumn: string;
  interval: string[];
}
export interface Item {
  id: string;
  kind: Kind;
  title: string;
  datasetId: string;
  layout: { x: number; y: number; w: number; h: number };
  query: Query;
  filters: Filter[];
  markdown: string;
  textFormat?: 'plain' | 'markdown';
  filter?: {
    column: string;
    op: Filter['op'];
    display?: 'dropdown' | 'buttons';
  } | null;
  assetId: string;
  color: string;
  decimals: number;
}
export interface Page {
  id: string;
  title: string;
  width: number;
  height: number;
  scroll: boolean;
  items: Item[];
  filters: Filter[];
}
export interface Definition {
  readModes?: Record<string, 'latest' | 'all'>;
  version: 1;
  datasetIds: string[];
  pages: Page[];
  formulas: Formula[];
  filters: Filter[];
}
interface DashboardMetadata {
  description?: string;
  id: string;
  title: string;
  projectId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}
export interface Summary extends DashboardMetadata {
  datasetIds: string[];
  pageCount: number;
}
export interface Dashboard extends DashboardMetadata {
  draft: Definition;
  published: Definition | null;
}
export interface Source {
  id: string;
  name: string;
  versionId: string;
  columns: { name: string; type: string }[];
  rows: number;
}
export interface Selection {
  sourceId: string;
  filter: Filter;
}
export interface Data {
  columns?: string[];
  rows?: Record<string, Scalar>[];
  dimensions?: string[];
  total?: number;
  offset?: number;
  density?: boolean;
  bounds?: number[];
  cellSize?: number[];
  value?: number | null;
  base?: number | null;
  delta?: number | null;
  percent?: number | null;
  success?: boolean | null;
  totals?: Record<string, Scalar>;
  rowTotals?: Record<string, Scalar>[];
}
export type Results = Record<
  string,
  { data?: Data; error?: string; cached?: boolean; computeMs?: number }
>;
export const catalog = [
  ['bar', 'Barre'],
  ['line', 'Linee'],
  ['pie', 'Torta'],
  ['donut', 'Ciambella'],
  ['scatter', 'Scatter'],
  ['histogram', 'Istogramma'],
  ['heatmap', 'Heatmap'],
  ['correlation', 'Correlazioni'],
  ['kpi', 'KPI'],
  ['table', 'Tabella'],
  ['pivot', 'Pivot'],
  ['text', 'Testo'],
  ['filter', 'Filtro'],
] as const;
export type Kind =
  | (typeof catalog)[number][0]
  | 'area'
  | 'box'
  | 'image'
  | 'separator';
export const aggregations: [Aggregation, string][] = [
  ['rows', 'Conteggio righe'],
  ['count', 'Conteggio valori'],
  ['distinct', 'Conteggio distinto'],
  ['sum', 'Somma'],
  ['mean', 'Media'],
  ['min', 'Minimo'],
  ['max', 'Massimo'],
  ['median', 'Mediana'],
  ['std', 'Deviazione standard'],
];
export const decorative = (kind: Kind) =>
  ['text', 'image', 'separator'].includes(kind);
export const newPage = (): Page => ({
  id: crypto.randomUUID(),
  title: 'Nuova pagina',
  width: 1280,
  height: 720,
  scroll: false,
  items: [],
  filters: [],
});
export const newItem = (kind: Kind, datasetId: string): Item => ({
  id: crypto.randomUUID(),
  kind,
  title: catalog.find(([k]) => k === kind)?.[1] || kind,
  datasetId: decorative(kind) ? '' : datasetId,
  layout: { x: 0, y: 0, w: 8, h: kind === 'separator' ? 2 : 10 },
  query: {
    dimensions: [],
    measures: [{ column: '', aggregation: 'rows' }],
    columns: [],
    x: '',
    y: '',
    series: '',
    bins: 20,
    sort: '',
    descending: false,
    search: '',
    offset: 0,
    target: null,
    direction: 'up',
    dateColumn: '',
    interval: [],
  },
  filters: [],
  markdown: '',
  textFormat: 'plain',
  ...(kind === 'filter'
    ? {
        filter: { column: '', op: 'in' as const, display: 'dropdown' as const },
      }
    : {}),
  assetId: '',
  color: '#2dd4bf',
  decimals: 2,
});
