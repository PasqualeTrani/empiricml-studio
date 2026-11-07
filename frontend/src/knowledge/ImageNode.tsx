import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useDiagram } from './DiagramContext';
import type { ShapeFlowNode } from './ShapeNode';
import { PORTS } from './geometry';

export function ImageNode({ data, selected }: NodeProps<ShapeFlowNode>) {
  const diagram = useDiagram();
  return (
    <div className="diagram-image">
      <NodeResizer
        isVisible={selected && diagram.interactive}
        keepAspectRatio
        minWidth={20}
        minHeight={20}
        onResizeStart={diagram.begin}
        onResizeEnd={diagram.end}
      />
      <img
        src={`/api/v1/diagrams/${diagram.notebookId}/images/${data.shape.assetId}`}
        alt={data.shape.text}
        draggable={false}
      />
      {PORTS.map((port) => (
        <span key={port} className={`shape-port port-${port}`} />
      ))}
    </div>
  );
}
