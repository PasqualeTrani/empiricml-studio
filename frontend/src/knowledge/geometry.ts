import type {
  Connection,
  Definition,
  Endpoint,
  Point,
  Port,
  Shape,
  ShapeKind,
  ConnectionKind,
  Color,
} from './types';
export const CATALOG: { kind: ShapeKind | ConnectionKind; label: string }[] = [
  { kind: 'text', label: 'Testo semplice' },
  { kind: 'circle', label: 'Cerchio con testo' },
  { kind: 'rectangle', label: 'Rettangolo con testo' },
  { kind: 'diamond', label: 'Rombo con testo' },
  { kind: 'arrow', label: 'Freccia dritta' },
  { kind: 'curved-arrow', label: 'Freccia curva' },
  { kind: 'line', label: 'Linea dritta' },
  { kind: 'curved-line', label: 'Linea curva' },
  { kind: 'bracket', label: 'Parentesi quadra' },
  { kind: 'brace', label: 'Parentesi graffa' },
];
export const PORTS: Port[] = ['top', 'right', 'bottom', 'left'];
export function attachable(shape: Shape) {
  return ['circle', 'rectangle', 'diamond', 'image'].includes(shape.kind);
}
export function textCapable(shape: Shape) {
  return !['bracket', 'brace', 'image'].includes(shape.kind);
}
export function portPosition(shape: Shape, port: Port): Point {
  return {
    x:
      shape.x +
      (port === 'left' ? 0 : port === 'right' ? shape.width : shape.width / 2),
    y:
      shape.y +
      (port === 'top'
        ? 0
        : port === 'bottom'
          ? shape.height
          : shape.height / 2),
  };
}
export function endpointPosition(endpoint: Endpoint, shapes: Shape[]): Point {
  if ('x' in endpoint) return endpoint;
  const shape = shapes.find((item) => item.id === endpoint.shapeId);
  if (!shape) throw new Error('Missing attachment shape');
  return portPosition(shape, endpoint.port);
}
export function snapEndpoint(
  point: Point,
  shapes: Shape[],
  radius: number,
): Endpoint {
  let closest: Endpoint = point;
  let distance = radius;
  for (const shape of shapes.filter(attachable))
    for (const port of PORTS) {
      const position = portPosition(shape, port);
      const next = Math.hypot(point.x - position.x, point.y - position.y);
      if (next < distance) {
        distance = next;
        closest = { shapeId: shape.id, port };
      }
    }
  return closest;
}
export function removeElements(
  definition: Definition,
  ids: Set<string>,
): Definition {
  return {
    ...definition,
    shapes: definition.shapes.filter((shape) => !ids.has(shape.id)),
    connections: definition.connections
      .filter((edge) => !ids.has(edge.id))
      .map((edge) => {
        const detach = (endpoint: Endpoint) =>
          'shapeId' in endpoint && ids.has(endpoint.shapeId)
            ? endpointPosition(endpoint, definition.shapes)
            : endpoint;
        return { ...edge, start: detach(edge.start), end: detach(edge.end) };
      }),
  };
}
export function addElement(
  definition: Definition,
  kind: ShapeKind | ConnectionKind,
  point: Point,
  color: Color,
): Definition {
  const id = crypto.randomUUID();
  if (['arrow', 'curved-arrow', 'line', 'curved-line'].includes(kind)) {
    const edge: Connection = {
      id,
      kind: kind as ConnectionKind,
      start: { x: point.x - 80, y: point.y },
      end: { x: point.x + 80, y: point.y },
      control: { x: point.x, y: point.y - 80 },
      color,
    };
    return { ...definition, connections: [...definition.connections, edge] };
  }
  const size = kind === 'circle' ? 140 : 180;
  return {
    ...definition,
    shapes: [
      ...definition.shapes,
      {
        id,
        kind: kind as ShapeKind,
        x: point.x - size / 2,
        y: point.y - 70,
        width: size,
        height: 140,
        text: '',
        color,
        bold: false,
        italic: false,
        strikethrough: false,
        orientation: 0,
      },
    ],
  };
}
export function connectionPath(connection: Connection, shapes: Shape[]) {
  const start = endpointPosition(connection.start, shapes),
    end = endpointPosition(connection.end, shapes);
  return `M ${start.x} ${start.y} ${connection.kind.startsWith('curved') ? `Q ${connection.control.x} ${connection.control.y}` : 'L'} ${end.x} ${end.y}`;
}
export function textTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      'input,textarea,select,[contenteditable="true"],[role="dialog"]:not(.resource-window)',
    )
  );
}
