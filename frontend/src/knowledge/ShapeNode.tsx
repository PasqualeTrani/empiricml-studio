import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import { useDiagram } from './DiagramContext';
import { attachable, PORTS, textCapable } from './geometry';
import type { Shape } from './types';
export type ShapeFlowNode = Node<{ shape: Shape }, 'shape'>;

function ShapeDrawing({ shape }: { shape: Shape }) {
  const common = {
    stroke: shape.color,
    strokeWidth: 2,
    fill: `${shape.color}18`,
    vectorEffect: 'non-scaling-stroke',
  };
  if (shape.kind === 'circle')
    return <ellipse cx="50" cy="50" rx="49" ry="49" {...common} />;
  if (shape.kind === 'rectangle')
    return <rect x="1" y="1" width="98" height="98" rx="3" {...common} />;
  if (shape.kind === 'diamond')
    return <polygon points="50,1 99,50 50,99 1,50" {...common} />;
  if (shape.kind === 'bracket' || shape.kind === 'brace')
    return (
      <path
        d={
          shape.kind === 'bracket'
            ? 'M 80 2 L 20 2 L 20 98 L 80 98'
            : 'M 80 2 C 20 2 35 15 35 30 Q 35 50 10 50 Q 35 50 35 70 C 35 85 20 98 80 98'
        }
        transform={`rotate(${shape.orientation} 50 50)`}
        {...common}
        fill="none"
      />
    );
  return null;
}
export function ShapeNode({ id, data, selected }: NodeProps<ShapeFlowNode>) {
  const { shape } = data;
  const diagram = useDiagram();
  const [editing, setEditing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const text = textCapable(shape);
  const edit = () => {
    if (text && diagram.interactive) {
      diagram.begin();
      setEditing(true);
    }
  };
  useEffect(() => {
    if (!diagram.interactive && editing) setEditing(false);
  }, [diagram.interactive, editing]);
  useShapeKeyboard(root, editing, edit);
  const textStyle = shapeTextStyle(shape);
  return (
    <div
      ref={root}
      className={`knowledge-shape shape-${shape.kind}`}
      onDoubleClick={edit}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !editing) {
          event.stopPropagation();
          edit();
        }
      }}
    >
      <NodeResizer
        isVisible={selected && !editing && diagram.interactive}
        minWidth={40}
        minHeight={40}
        keepAspectRatio={shape.kind === 'circle'}
        onResizeStart={diagram.begin}
        onResizeEnd={diagram.end}
      />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <ShapeDrawing shape={shape} />
      </svg>
      {text &&
        (editing ? (
          <textarea
            autoFocus
            aria-label="Testo elemento"
            className="nodrag nopan nowheel"
            value={shape.text}
            style={textStyle}
            onChange={(event) =>
              diagram.shape(id, { text: event.target.value })
            }
            onBlur={() => {
              setEditing(false);
              diagram.end();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                root.current
                  ?.closest<HTMLElement>('.react-flow__node')
                  ?.focus();
                setEditing(false);
                diagram.end();
              }
            }}
          />
        ) : (
          <div className="shape-text" style={textStyle}>
            {shape.text || <span className="shape-placeholder">Testo</span>}
          </div>
        ))}
      {attachable(shape) &&
        PORTS.map((port) => (
          <span key={port} className={`shape-port port-${port}`} />
        ))}
    </div>
  );
}

function shapeTextStyle(shape: Shape) {
  const textStyle = {
    color: shape.kind === 'text' ? shape.color : undefined,
    fontWeight: shape.bold ? 700 : 400,
    fontStyle: shape.italic ? 'italic' : 'normal',
    textDecoration: shape.strikethrough ? 'line-through' : 'none',
  };
  return textStyle;
}

function useShapeKeyboard(
  root: import('react').RefObject<HTMLDivElement | null>,
  editing: boolean,
  edit: () => void,
) {
  useEffect(() => {
    const node = root.current?.closest('.react-flow__node');
    const keydown = (event: Event) => {
      if (
        (event as KeyboardEvent).key === 'Enter' &&
        event.target === node &&
        !editing
      ) {
        event.stopPropagation();
        edit();
      }
    };
    node?.addEventListener('keydown', keydown);
    return () => node?.removeEventListener('keydown', keydown);
  });
}
