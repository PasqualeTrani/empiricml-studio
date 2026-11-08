import { endpointPosition } from './geometry';
import type { Connection, Definition, Endpoint, Point, Shape } from './types';

export function selectionRect(a: Point, b: Point) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}
type Rect = ReturnType<typeof selectionRect>;
const contains = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

// Solve each rectangle boundary against the visible quadratic, including tangencies.
function roots(start: number, control: number, end: number, boundary: number) {
  const a = start - 2 * control + end,
    b = 2 * (control - start),
    c = start - boundary;
  if (Math.abs(a) < 1e-10) return Math.abs(b) < 1e-10 ? [] : [-c / b];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return [];
  return [
    (-b - Math.sqrt(discriminant)) / (2 * a),
    (-b + Math.sqrt(discriminant)) / (2 * a),
  ];
}
function intersectsCurve(rect: Rect, start: Point, control: Point, end: Point) {
  if (contains(rect, start) || contains(rect, end)) return true;
  const candidates = [
    ...roots(start.x, control.x, end.x, rect.x),
    ...roots(start.x, control.x, end.x, rect.x + rect.width),
    ...roots(start.y, control.y, end.y, rect.y),
    ...roots(start.y, control.y, end.y, rect.y + rect.height),
  ];
  return candidates.some((t) => {
    if (t < 0 || t > 1) return false;
    const at = (axis: 'x' | 'y') =>
      (1 - t) ** 2 * start[axis] +
      2 * (1 - t) * t * control[axis] +
      t ** 2 * end[axis];
    const tolerance = 1e-7;
    return contains(
      {
        x: rect.x - tolerance,
        y: rect.y - tolerance,
        width: rect.width + 2 * tolerance,
        height: rect.height + 2 * tolerance,
      },
      { x: at('x'), y: at('y') },
    );
  });
}
function intersectsConnection(rect: Rect, edge: Connection, shapes: Shape[]) {
  const start = endpointPosition(edge.start, shapes),
    end = endpointPosition(edge.end, shapes);
  const control = edge.kind.startsWith('curved')
    ? edge.control
    : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  if (intersectsCurve(rect, start, control, end)) return true;
  if (!edge.kind.includes('arrow')) return false;
  const angle = Math.atan2(end.y - control.y, end.x - control.x);
  return [-6, 6].some((y) => {
    const wing = {
      x: end.x - 12 * Math.cos(angle) - y * Math.sin(angle),
      y: end.y - 12 * Math.sin(angle) + y * Math.cos(angle),
    };
    return intersectsCurve(
      rect,
      end,
      { x: (end.x + wing.x) / 2, y: (end.y + wing.y) / 2 },
      wing,
    );
  });
}
export function elementsInRect(definition: Definition, rect: Rect) {
  return new Set([
    ...definition.shapes
      .filter(
        (shape) =>
          shape.x <= rect.x + rect.width &&
          shape.x + shape.width >= rect.x &&
          shape.y <= rect.y + rect.height &&
          shape.y + shape.height >= rect.y,
      )
      .map((shape) => shape.id),
    ...definition.connections
      .filter((edge) => intersectsConnection(rect, edge, definition.shapes))
      .map((edge) => edge.id),
  ]);
}
export function translateSelection(
  definition: Definition,
  selected: Set<string>,
  delta: Point,
): Definition {
  const point = (value: Point) => ({
    x: value.x + delta.x,
    y: value.y + delta.y,
  });
  // Attached endpoints remain references, following only their own shape.
  const endpoint = (value: Endpoint) =>
    'shapeId' in value ? value : point(value);
  return {
    ...definition,
    shapes: definition.shapes.map((shape) =>
      selected.has(shape.id) ? { ...shape, ...point(shape) } : shape,
    ),
    connections: definition.connections.map((edge) =>
      selected.has(edge.id)
        ? {
            ...edge,
            start: endpoint(edge.start),
            end: endpoint(edge.end),
            control: point(edge.control),
          }
        : edge,
    ),
  };
}
