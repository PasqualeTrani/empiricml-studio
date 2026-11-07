import { useState } from 'react';
import { CanvasDialog } from '../components/CanvasDialog';

export type DataflowPickerProps = {
  flows: { id: string; name: string }[];
  operation: string;
  onClose: () => void;
  onConfirm: (ids: string[]) => void;
};
export function CustomDataflowPicker({
  flows,
  onClose,
  onConfirm,
}: DataflowPickerProps) {
  const [ordered, setOrdered] = useState([flows[0].id]);
  const toggle = (id: string) =>
    setOrdered((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  return (
    <CanvasDialog
      title="Scegli dataflow"
      onClose={onClose}
      onConfirm={() => {
        if (ordered.length) onConfirm(ordered);
      }}
    >
      <fieldset className="etl-form">
        <legend>Ingressi (ordine di selezione)</legend>
        <ul>
          {flows.map((flow) => (
            <li key={flow.id}>
              <FlowChoice
                flow={flow}
                order={ordered.indexOf(flow.id)}
                onToggle={() => toggle(flow.id)}
              />
            </li>
          ))}
        </ul>
        {!ordered.length && <p role="alert">Scegli almeno un dataflow.</p>}
      </fieldset>
    </CanvasDialog>
  );
}
function FlowChoice({
  flow,
  order,
  onToggle,
}: {
  flow: { id: string; name: string };
  order: number;
  onToggle: () => void;
}) {
  return (
    <label>
      <span>
        {flow.name}
        {order >= 0 ? ` · ${order + 1}` : ''}
      </span>
      <input type="checkbox" checked={order >= 0} onChange={onToggle} />
    </label>
  );
}
