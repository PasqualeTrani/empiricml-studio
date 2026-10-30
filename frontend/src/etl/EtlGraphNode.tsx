import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { OperationIcon } from './OperationIcon';
import { AlertCircle } from 'lucide-react';
import { type MouseEvent as ReactMouseEvent } from 'react';
import { PERIMETER_HANDLES, type PerimeterHandle } from './etlGraphHelpers';

type GraphNodeData = {
  label: string;
  issue?: string;
  category: string;
  operation: string;
  incomplete: boolean;
  onFocus: (id: string) => void;
  onBlur: (id: string) => void;
  onHover: (id: string) => void;
  onLeave: (id: string) => void;
  onEdit: (id: string) => void;
  onContext: (event: ReactMouseEvent, id: string) => void;
};

export type GraphNode = Node<GraphNodeData>;

const HANDLE_POSITIONS: Record<PerimeterHandle, Position> = {
  top: Position.Top,
  'top-right': Position.Top,
  right: Position.Right,
  'bottom-right': Position.Bottom,
  bottom: Position.Bottom,
  'bottom-left': Position.Bottom,
  left: Position.Left,
  'top-left': Position.Top,
};

function DiagramNode({ id, data }: NodeProps<GraphNode>) {
  return (
    <div
      className={`etl-diagram-node etl-category-${data.category} ${data.incomplete ? 'etl-node-incomplete' : data.issue ? 'etl-node-invalid' : ''}`}
      tabIndex={0}
      onFocus={() => data.onFocus(id)}
      onBlur={() => data.onBlur(id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.stopPropagation();
          data.onEdit(id);
        }
      }}
      onMouseEnter={() => data.onHover(id)}
      onMouseLeave={() => data.onLeave(id)}
      onDoubleClick={(event) => {
        event.stopPropagation();
        data.onEdit(id);
      }}
      onContextMenu={(event) => data.onContext(event, id)}
    >
      {PERIMETER_HANDLES.map((handle) => (
        <Handle
          key={handle}
          id={handle}
          type="source"
          position={HANDLE_POSITIONS[handle]}
          className={`etl-handle etl-handle-${handle}`}
        />
      ))}
      <OperationIcon operation={data.operation} size={64} />
      <strong className="etl-diagram-node-title">
        {data.issue && <AlertCircle size={16} aria-label={data.issue} />}
        <span>{data.label}</span>
      </strong>
    </div>
  );
}

export const nodeTypes = { etl: DiagramNode };
