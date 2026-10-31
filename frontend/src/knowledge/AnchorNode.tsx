import { Handle, Position } from '@xyflow/react';

export function AnchorNode() {
  return (
    <>
      <Handle type="source" position={Position.Top} />
      <Handle type="target" position={Position.Top} />
    </>
  );
}
