export const COLORS = [
  '#EBD4CB',
  '#CA827B',
  '#D17A90',
  '#8DA0B9',
  '#9BB8A5',
  '#D8BC8A',
  '#B2A3CC',
] as const;
export const COLOR_NAMES = [
  'Avorio',
  'Rosa',
  'Bacca chiaro',
  'Blu polvere',
  'Salvia',
  'Sabbia',
  'Lavanda',
];
export type Color = (typeof COLORS)[number];
export type Point = { x: number; y: number };
export type Port = 'top' | 'right' | 'bottom' | 'left';
export type Endpoint = Point | { shapeId: string; port: Port };
export type ShapeKind =
  | 'text'
  | 'circle'
  | 'rectangle'
  | 'diamond'
  | 'bracket'
  | 'brace'
  | 'image';
export type ConnectionKind = 'arrow' | 'curved-arrow' | 'line' | 'curved-line';
export type Shape = Point & {
  id: string;
  kind: ShapeKind;
  width: number;
  height: number;
  assetId?: string;
  text: string;
  color: Color;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  orientation: 0 | 90 | 180 | 270;
};
export type Connection = {
  id: string;
  kind: ConnectionKind;
  start: Endpoint;
  end: Endpoint;
  control: Point;
  color: Color;
};
export type Definition = {
  version: 1 | 2 | 3;
  shapes: Shape[];
  connections: Connection[];
};
export type Summary = {
  sizeBytes?: number;
  id: string;
  projectId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
};
export type Document = Summary & { markdown: string };
export type Diagram = Summary & { definition: Definition };
export type Resource = Document | Diagram;
export type Collection = 'documents' | 'diagrams';
export function collectionOf(resource: Resource): Collection {
  return 'markdown' in resource ? 'documents' : 'diagrams';
}
export function payload(resource: Resource) {
  return 'markdown' in resource
    ? { title: resource.title, markdown: resource.markdown }
    : { title: resource.title, definition: resource.definition };
}

export type PythonNotebook = Summary & { resourceType: 'python-notebook' };
export type KnowledgeResource = Resource | PythonNotebook;
