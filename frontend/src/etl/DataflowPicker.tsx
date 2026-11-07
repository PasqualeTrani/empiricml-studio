import {
  CustomDataflowPicker,
  type DataflowPickerProps,
} from './CustomDataflowPicker';
import { useState } from 'react';
import { CanvasDialog } from '../components/CanvasDialog';

export function DataflowPicker(props: DataflowPickerProps) {
  return props.operation === 'custom_function' ? (
    <CustomDataflowPicker {...props} />
  ) : (
    <StandardDataflowPicker {...props} />
  );
}

function StandardDataflowPicker({
  flows,
  operation,
  onClose,
  onConfirm,
}: {
  flows: { id: string; name: string }[];
  operation: string;
  onClose: () => void;
  onConfirm: (ids: string[]) => void;
}) {
  const merge = operation === 'join' || operation === 'union';
  const [first, setFirst] = useState(flows[0].id);
  const [second, setSecond] = useState(flows[1]?.id || '');
  const select = (
    label: string,
    value: string,
    onChange: (id: string) => void,
  ) => (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {flows.map((flow) => (
          <option key={flow.id} value={flow.id}>
            {flow.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <CanvasDialog
      title={merge ? 'Unisci dataflow' : 'Scegli dataflow'}
      onClose={onClose}
      onConfirm={() => {
        if (!merge || first !== second)
          onConfirm(merge ? [first, second] : [first]);
      }}
    >
      <div className="etl-form">
        {select(
          merge
            ? operation === 'join'
              ? 'Ingresso sinistro'
              : 'Primo ingresso'
            : 'Dataflow',
          first,
          setFirst,
        )}
        {merge && (
          <>
            {select(
              operation === 'join' ? 'Ingresso destro' : 'Secondo ingresso',
              second,
              setSecond,
            )}
            <button
              type="button"
              onClick={() => {
                setFirst(second);
                setSecond(first);
              }}
            >
              Inverti ingressi
            </button>
            {first === second && (
              <p role="alert">Scegli due dataflow distinti.</p>
            )}
          </>
        )}
      </div>
    </CanvasDialog>
  );
}
