import type { Column, Dataset, Experiment } from '../types/empiric';

export interface ConnectorCatalog {
  kind: string;
  label: string;
  family: 'file' | 'sql';
  fields: string[];
  secrets: string[];
}
export interface Connector {
  id: string;
  projectId: string;
  name: string;
  description: string;
  kind: string;
  configuration: Record<string, string>;
  configuredSecrets: string[];
}
export interface EtlNode {
  id: string;
  operation: string;
  label: string;
  configured?: boolean;
  parameters: Record<string, unknown>;
  position: { x: number; y: number };
}
export interface EtlEdge {
  id: string;
  source: string;
  target: string;
  port: 'input' | 'left' | 'right';
}
export interface EtlDefinition {
  layout?: { flowOrigins: Record<string, { x: number; y: number }> } | null;
  version: 2;
  nodes: EtlNode[];
  edges: EtlEdge[];
  output: string | null;
  annotations?: import('./annotationGeometry').EtlAnnotations | null;
}
export interface Etl {
  createdAt?: string;
  updatedAt?: string;
  outputDatasetId?: string;
  datasetSettings?: import('./DatasetSettings').DatasetSettings;
  id: string;
  projectId: string;
  name: string;
  description: string;
  filename: string;
  definition: EtlDefinition;
  latestDatasetId: string | null;
}
export interface EtlField {
  name: string;
  label: string;
  type: string;
  default: unknown;
  options: string[] | null;
}
export interface EtlOperation {
  operation: string;
  label: string;
  category: string;
  fields: EtlField[];
}
export interface EtlPreview {
  columns: Column[];
  rows: Record<string, unknown>[];
  disconnected: string[];
}
export interface EtlJob {
  modelVersions?: Record<string, string>;
  inputVersions?: Record<string, string>;
  id: string;
  status: Experiment['status'];
  error: string | null;
  createdAt: string;
  result: Dataset | EtlPreview | { message: string } | null;
}
export type Expression =
  | { column: string }
  | { literal: unknown }
  | { op: string; args: Expression[] };

export interface DatasetVersion extends Dataset {
  projectDatasetId: string;
  projectId: string;
  createdAt: string;
  path: string;
}
export interface ProjectDataset {
  scheduleOwnerId?: string | null;
  scheduleOwnerName?: string | null;
  createdAt?: string;
  datasetSettings?: import('./DatasetSettings').DatasetSettings;
  revision?: number;
  sizeBytes?: number;
  dataUpdatedAt?: string | null;
  nextRunAt?: string | null;
  id: string;
  projectId: string;
  name: string;
  description: string;
  origin: 'datascript' | 'independent' | 'etl';
  source: Record<string, unknown>;
  currentVersionId: string | null;
  currentVersion: DatasetVersion | null;
  operation: { id: string; status: string; error: string | null } | null;
  updatedAt: string;
}

export interface EtlNodeSchema {
  inputs: { source: string; port: string; columns: Column[] | null }[];
  output: Column[] | null;
  issue: string | null;
}
export interface EtlSchemas {
  inputVersions: Record<string, string>;
  nodes: Record<string, EtlNodeSchema>;
}

export interface DatasetSelection {
  projectDatasetId: string;
  readMode: 'latest' | 'all';
}
export interface DatasetPartition {
  versionId: string;
  logicalPath: string;
  path: string;
  createdAt: string;
  updatedAt: string;
  sizeBytes: number;
}
