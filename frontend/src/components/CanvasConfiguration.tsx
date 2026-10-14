import { SelectionConfiguration } from './SelectionConfiguration';
import { useState } from 'react';
import { Laboratory, PipelineStep } from '../types/empiric';
import { CanvasDialog } from './CanvasDialog';
import { PipelineEditor } from './CanvasCatalog';
import { ParameterEditor } from './EditorControls';
import { AlgorithmDialog } from './AlgorithmDialog';

export type CanvasEditing =
  | { kind: 'step'; step: PipelineStep }
  | { kind: 'model'; name: string; id?: string }
  | { kind: 'feature'; name: string }
  | { kind: 'target'; name: string };
export function CanvasConfiguration({
  editing,
  editor,
  laboratory,
  onClose,
}: {
  editing: CanvasEditing;
  editor: PipelineEditor;
  laboratory: Laboratory;
  onClose: () => void;
}) {
  if (editing.kind === 'step')
    return (
      <StepConfiguration
        step={editing.step}
        editor={editor}
        target={laboratory.targetVariable}
        onClose={onClose}
      />
    );
  if (editing.kind === 'model')
    return (
      <AlgorithmDialog
        id={editing.id}
        name={editing.name}
        editor={editor}
        laboratory={laboratory}
        onClose={onClose}
      />
    );
  return (
    <SelectionConfiguration
      editing={editing}
      editor={editor}
      onClose={onClose}
    />
  );
}

function StepConfiguration({
  step,
  editor,
  target,
  onClose,
}: {
  step: PipelineStep;
  editor: PipelineEditor;
  target: string;
  onClose: () => void;
}) {
  const [local, setLocal] = useState(() => structuredClone(step));
  const existing = editor.config.steps.findIndex((s) => s.id === step.id);
  const index = existing < 0 ? editor.config.steps.length : existing;
  return (
    <CanvasDialog
      title={step.transformer}
      onRemove={
        existing < 0
          ? undefined
          : () => {
              editor.change({
                steps: editor.config.steps.filter(
                  (item) => item.id !== step.id,
                ),
              });
              onClose();
            }
      }
      onClose={onClose}
      onConfirm={() => {
        const steps = [...editor.config.steps];
        steps[index] = local;
        editor.change({ steps });
        onClose();
      }}
    >
      {editor.catalog?.transformers
        .find((t) => t.name === step.transformer)
        ?.parameters.map((parameter) => (
          <ParameterEditor
            key={parameter.name}
            parameter={parameter}
            value={local.parameters[parameter.name]}
            columns={editor.available(index)}
            generated={editor.generated(index)}
            status={editor.schemaStatus(index)}
            target={target}
            onChange={(value) => {
              const parameters = { ...local.parameters };
              if (value === undefined) delete parameters[parameter.name];
              else parameters[parameter.name] = value;
              setLocal({ ...local, parameters });
            }}
          />
        ))}
    </CanvasDialog>
  );
}
