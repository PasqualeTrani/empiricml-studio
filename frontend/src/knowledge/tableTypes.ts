export type GroupValue = string | number | boolean | null;
export type TableColumn = {
  key: string;
  label: string;
  path?: GroupValue[] | null;
};
export type TableRow = {
  id: number | null;
  values: Record<string, unknown>;
  path?: GroupValue[];
  label?: string;
  expandable?: boolean;
};
export type TableWindow = {
  columns: TableColumn[];
  rows: TableRow[];
  totals?: Record<string, unknown>;
  rowCount: number;
  columnCount: number;
  offset: number;
  columnOffset: number;
  nextOffset: number;
};
export type TableFilter = {
  column: string;
  operator: 'contains' | 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'isNull';
  value: GroupValue;
};
export type TableQuery = {
  mode: 'rows' | 'pivot' | 'cell';
  offset?: number;
  limit?: number;
  columnOffset?: number;
  columnLimit?: number;
  filters?: TableFilter[];
  sort?: { column: string; descending: boolean }[];
  path?: GroupValue[];
  columnPath?: GroupValue[] | null;
  rowId?: number;
  column?: string;
};
