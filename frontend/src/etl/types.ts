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
export interface SourceFile {
  id: string;
  path: string;
  name: string;
  size: number;
}
export interface EtlNode {
  id: string;
  operation: string;
  label: string;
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
  version: 1;
  nodes: EtlNode[];
  edges: EtlEdge[];
  output: string | null;
}
export interface Etl {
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
