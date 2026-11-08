import { useReactFlow, type Edge, type EdgeProps } from '@xyflow/react';
import type { PointerEvent } from 'react';
import { useDiagram } from './DiagramContext';
import { connectionPath, endpointPosition, snapEndpoint } from './geometry';
import type { Connection, Point } from './types';
export type ConnectionFlowEdge = Edge<{ connection: Connection }, 'connection'>;

export function ConnectionEdge({
  id,
  selected,
}: EdgeProps<ConnectionFlowEdge>) {
  const diagram = useDiagram();
  const flow = useReactFlow();
  const drag = useConnectionDrag(id);
  // React Flow updates its internal edge store after the outer render. Resolve
  // the edge and shapes from one snapshot when a shape is deleted or undone.
  const edge = diagram.definition.connections.find((item) => item.id === id);
  if (!edge) return null;
  const shapes = diagram.definition.shapes;
  const start = endpointPosition(edge.start, shapes),
    end = endpointPosition(edge.end, shapes);
  const path = connectionPath(edge, shapes);
  const curved = edge.kind.startsWith('curved');
  const arrow = edge.kind.includes('arrow');
  const angle =
    (Math.atan2(
      end.y - (curved ? edge.control.y : start.y),
      end.x - (curved ? edge.control.x : start.x),
    ) *
      180) /
    Math.PI;
  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        className="react-flow__edge-interaction"
        onPointerDown={(event) => {
          if (
            !diagram.groupDragging &&
            selected &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.metaKey
          )
            drag(event, 'all');
        }}
      />
      <path
        d={path}
        fill="none"
        stroke={edge.color}
        strokeWidth={selected ? 3 : 2}
        style={{ pointerEvents: 'none' }}
      />
      {arrow && (
        <path
          d="M -12 -6 L 0 0 L -12 6"
          transform={`translate(${end.x} ${end.y}) rotate(${angle})`}
          fill="none"
          stroke={edge.color}
          strokeWidth={2}
          style={{ pointerEvents: 'none' }}
        />
      )}
      {selected && diagram.interactive && (
        <>
          {curved && (
            <path
              d={`M ${start.x} ${start.y} L ${edge.control.x} ${edge.control.y} L ${end.x} ${end.y}`}
              fill="none"
              stroke={edge.color}
              strokeDasharray="4 5"
              opacity={0.35}
            />
          )}
          {(
            [
              ['start', start, 'Inizio'],
              ['end', end, 'Fine'],
              ...(curved ? [['control', edge.control, 'Curvatura']] : []),
            ] as ['start' | 'end' | 'control', Point, string][]
          ).map(([part, point, label]) => (
            <circle
              key={part}
              cx={point.x}
              cy={point.y}
              r={7 / flow.getZoom()}
              fill="#000b29"
              stroke={edge.color}
              strokeWidth={2 / flow.getZoom()}
              className="nodrag nopan connection-handle"
              aria-label={label}
              onPointerDown={(event) => drag(event, part)}
            />
          ))}
        </>
      )}
    </g>
  );
}

function useConnectionDrag(id: string) {
  const diagram = useDiagram();
  const flow = useReactFlow();
  const edge = diagram.definition.connections.find((item) => item.id === id);
  const shapes = diagram.definition.shapes;
  function drag(
    event: PointerEvent<SVGElement>,
    part: 'start' | 'end' | 'control' | 'all',
  ) {
    if (!edge || event.button !== 0 || !diagram.interactive) return;
    const start = endpointPosition(edge.start, shapes);
    const end = endpointPosition(edge.end, shapes);
    const control = edge.control;
    event.stopPropagation();
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    const origin = flow.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    });
    diagram.begin();
    const move = (moving: globalThis.PointerEvent) => {
      const point = flow.screenToFlowPosition({
        x: moving.clientX,
        y: moving.clientY,
      });
      if (part === 'all') {
        const translate = (value: Point) => ({
          x: value.x + point.x - origin.x,
          y: value.y + point.y - origin.y,
        });
        diagram.connection(id, {
          start: translate(start),
          end: translate(end),
          control: translate(control),
        });
      } else
        diagram.connection(id, {
          [part]:
            part === 'control'
              ? point
              : snapEndpoint(point, shapes, 20 / flow.getZoom()),
        });
    };
    const finish = () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', finish);
      element.removeEventListener('pointercancel', finish);
      diagram.end();
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', finish);
    element.addEventListener('pointercancel', finish);
  }
  return drag;
}
