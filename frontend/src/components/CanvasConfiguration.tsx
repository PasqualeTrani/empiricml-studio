import type { CanvasContext } from './CanvasCatalog';
import { SelectionConfiguration } from './SelectionConfiguration';
import { useState } from 'react';
import { PipelineStep } from '../types/empiric';
import { CanvasDialog } from './CanvasDialog';
import { PipelineEditor } from './CanvasCatalog';
import { ParameterEditor } from './EditorControls';
import { AlgorithmDialog } from './AlgorithmDialog';

export type CanvasEditing =
  | { kind: 'step'; step: PipelineStep }
  | { kind: 'model'; name: string; id?: string }
  | { kind: 'feature'; name: string }
  | { kind: 'target'; name: string; mode: 'add' | 'edit' }
  | { kind: 'baseline'; id?: string };
export function CanvasConfiguration({
  editing,
  editor,
  laboratory,
  onClose,
}: {
  editing: CanvasEditing;
  editor: PipelineEditor;
  laboratory: CanvasContext;
  onClose: () => void;
}) {
  if (editing.kind === 'baseline')
    return (
      <BaselineConfiguration
        id={editing.id}
        editor={editor}
        onClose={onClose}
      />
    );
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

function BaselineConfiguration({
  id,
  editor,
  onClose,
}: {
  id?: string;
  editor: PipelineEditor;
  onClose: () => void;
}) {
  return (
    <CanvasDialog
      title="Baseline native"
      onClose={onClose}
      onRemove={
        id
          ? () => {
              editor.change({
                algorithms: editor.config.algorithms.filter((a) => a.id !== id),
              });
              onClose();
            }
          : undefined
      }
      onConfirm={() => {
        if (!id && !editor.config.algorithms.some((a) => a.kind === 'baseline'))
          editor.change({
            algorithms: [
              ...editor.config.algorithms,
              { kind: 'baseline', id: crypto.randomUUID() },
            ],
          });
        onClose();
      }}
    >
      <p>
        {editor.catalog?.baselines?.length || 0} ricette native. Preprocessing e
        parametri interni fissi, eseguiti dopo le trasformazioni e le features
        comuni.
      </p>
      <div className="baseline-recipes">
        {editor.catalog?.baselines?.map((preset) => (
          <article key={preset.id}>
            <strong>{preset.modelAlgorithm}</strong>
            <small>{preset.id}</small>
            <pre>
              {JSON.stringify(
                {
                  preprocessing: preset.preprocessing,
                  parameters: preset.parameters || {},
                },
                null,
                2,
              )}
            </pre>
          </article>
        ))}
      </div>
    </CanvasDialog>
  );
}
