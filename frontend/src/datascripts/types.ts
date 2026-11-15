export interface DatascriptSummary {
  id: string;
  projectId: string;
  name: string;
  description: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  lastStartedAt: string | null;
  outputDatasetId: string | null;
}

export type Mode = 'code' | 'connection' | 'file';
export const DEFAULT_CODE = 'import polars as pl\n\n\ndef main():\n    pass\n';
export interface Authoring {
  code: string;
  connections: Record<string, string>;
  files: Record<string, string>;
  mode: Mode;
  source: Record<string, unknown>;
  lastTemplate: string;
}
export interface Datascript extends DatascriptSummary, Authoring {}
export const defaults: Authoring = {
  code: DEFAULT_CODE,
  connections: {},
  files: {},
  mode: 'code',
  source: {},
  lastTemplate: DEFAULT_CODE,
};

export interface Run {
  id: string;
  status: string;
  revision: number;
  environmentVersion: string;
  createdAt: string;
  startedAt?: string;
  error: string | null;
  logs?: string;
}

export const payload = (value: Datascript) => ({
  name: value.name,
  description: value.description,
  code: value.code,
  connections: value.connections,
  files: value.files,
  mode: value.mode,
  source: value.source,
  lastTemplate: value.lastTemplate,
});
