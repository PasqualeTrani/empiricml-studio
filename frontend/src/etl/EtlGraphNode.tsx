import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { OperationIcon } from './OperationIcon';
import { AlertCircle } from 'lucide-react';
import { useRef, type MouseEvent as ReactMouseEvent } from 'react';

type GraphNodeData = {
  label: string;
  flowName?: string;
  issue?: string;
  category: string;
  operation: string;
  incomplete: boolean;
  focusable?: boolean;
  onFocus: (id: string, keyboard: boolean) => void;
  onBlur: (id: string) => void;
  onHover: (id: string) => void;
  onLeave: (id: string) => void;
  onEdit: (id: string) => void;
  onContext: (event: ReactMouseEvent, id: string) => void;
};

export type GraphNode = Node<GraphNodeData>;

const HANDLE_POSITIONS = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

function DiagramNode({ id, data }: NodeProps<GraphNode>) {
  const pointerFocus = useRef(false);
  return (
    <div className="etl-dataflow-group">
      <div
        className={`etl-diagram-node etl-category-${data.category} ${data.incomplete ? 'etl-node-incomplete' : data.issue ? 'etl-node-invalid' : ''}`}
        tabIndex={data.focusable === false ? -1 : 0}
        onPointerDown={() => {
          pointerFocus.current = true;
        }}
        onFocus={() => {
          data.onFocus(id, !pointerFocus.current);
          pointerFocus.current = false;
        }}
        onBlur={() => {
          pointerFocus.current = false;
          data.onBlur(id);
        }}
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
        <div className="etl-icon-anchor">
          {Object.entries(HANDLE_POSITIONS).map(([handle, position]) => (
            <Handle
              key={handle}
              id={handle}
              type="source"
              position={position}
              isConnectable={false}
              className={`etl-handle etl-handle-${handle}`}
            />
          ))}
          <OperationIcon operation={data.operation} size={64} />
        </div>
        <strong className="etl-diagram-node-title">
          {data.issue && <AlertCircle size={16} aria-label={data.issue} />}
          <span>{data.label}</span>
        </strong>
      </div>
      {data.flowName && <span className="etl-flow-name">{data.flowName}</span>}
    </div>
  );
}

export const nodeTypes = { etl: DiagramNode };
