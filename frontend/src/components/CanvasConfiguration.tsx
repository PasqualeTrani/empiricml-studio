import { useState } from 'react';
import {
  EditorConfiguration,
  Laboratory,
  PipelineStep,
} from '../types/empiric';
import { updateConfiguration } from '../hooks/usePipelineEditor';
import { CanvasDialog } from './CanvasDialog';
import { PipelineEditor } from './CanvasCatalog';
import { ParameterEditor } from './EditorControls';
import { ModelParameters } from './ModelSettings';
import { MultiRunSettings } from './LaunchSettings';
import { HpoSettingsPanel } from './HpoSettings';

export type CanvasEditing =
  | { kind: 'step'; step: PipelineStep }
  | { kind: 'model'; name: string }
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
      <AlgorithmConfiguration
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

function AlgorithmConfiguration({
  name,
  editor,
  laboratory,
  onClose,
}: {
  name: string;
  editor: PipelineEditor;
  laboratory: Laboratory;
  onClose: () => void;
}) {
  const [local, setLocal] = useState(() =>
    structuredClone(
      name === editor.config.modelAlgorithm
        ? editor.config
        : updateConfiguration(editor.config, {
            modelAlgorithm: name,
            hyperparameters: {},
          }),
    ),
  );
  const change = (values: Partial<EditorConfiguration>) =>
    setLocal((c) => ({ ...c, ...values }));
  const settings = local.editor || {
    mode: 'single',
    parameter: '',
    values: [],
  };
  return (
    <CanvasDialog
      title={name}
      onClose={onClose}
      onConfirm={() => {
        editor.setConfig(local);
        onClose();
      }}
    >
      {local.baselinePresetId ? (
        <p>
          Ricetta baseline: {local.baselinePresetId}. Parametri fissi;
          sostituisci algoritmo per modificarli.
        </p>
      ) : (
        <>
          {settings.mode === 'multi-run' && (
            <MultiRunSettings
              settings={settings}
              catalog={editor.catalog}
              config={local}
              onChange={(value) => change({ editor: value })}
            />
          )}
          {settings.mode === 'hpo' && settings.hpo && (
            <HpoSettingsPanel
              settings={settings.hpo}
              laboratory={laboratory}
              parameters={editor.catalog?.models[name] || []}
              onChange={(hpo) => change({ editor: { ...settings, hpo } })}
            />
          )}
          <ModelParameters
            config={local}
            catalog={editor.catalog}
            change={change}
            varyingParameter={
              settings.mode === 'multi-run' ? settings.parameter : undefined
            }
          />
        </>
      )}
    </CanvasDialog>
  );
}

function SelectionConfiguration({
  editing,
  editor,
  onClose,
}: {
  editing: Extract<CanvasEditing, { kind: 'feature' | 'target' }>;
  editor: PipelineEditor;
  onClose: () => void;
}) {
  const [selection, setSelection] = useState(editing.name);
  const feature = editing.kind === 'feature';
  const options = feature
    ? editor.available(editor.config.steps.length)
    : (editor.catalog?.targetTransforms || []).map((t) => t.name);
  const column = (editor.preview?.columns || editor.dataset?.columns)?.find(
    (c) => c.name === editing.name,
  );
  return (
    <CanvasDialog
      title={editing.name}
      onClose={onClose}
      onConfirm={() => {
        editor.change(
          feature
            ? {
                features: [
                  ...new Set(
                    editor.config.features.map((name) =>
                      name === editing.name ? selection : name,
                    ),
                  ),
                ],
              }
            : { targetTransform: selection },
        );
        onClose();
      }}
    >
      {feature ? (
        <p>
          {column?.type || 'Non disponibile'} ·{' '}
          {editor.generated(editor.config.steps.length).includes(editing.name)
            ? 'Generata'
            : 'Originale'}
        </p>
      ) : (
        <p>
          {
            editor.catalog?.targetTransforms?.find((t) => t.name === selection)
              ?.domain
          }
        </p>
      )}
      <label>
        Sostituisci selezione
        <select
          value={selection}
          onChange={(event) => setSelection(event.target.value)}
        >
          {!options.includes(selection) && <option>{selection}</option>}
          {options.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => {
          editor.change(
            feature
              ? {
                  features: editor.config.features.filter(
                    (name) => name !== editing.name,
                  ),
                }
              : { targetTransform: null },
          );
          onClose();
        }}
      >
        Rimuovi
      </button>
    </CanvasDialog>
  );
}
