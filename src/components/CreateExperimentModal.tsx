import { useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { Experiment, Laboratory } from '../types/empiric';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { FeaturePicker } from './EditorControls';
import { PipelineSteps } from './PipelineSteps';
import { ModelParameters, EarlyStoppingSettings } from './ModelSettings';
export { emptyConfiguration } from '../hooks/usePipelineEditor';

interface Props {
  isOpen: boolean;
  laboratory: Laboratory;
  onClose: () => void;
  onAddExperiment: (experiment: Experiment) => void;
}
export function CreateExperimentModal({
  isOpen,
  laboratory,
  onClose,
  onAddExperiment,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  useModalFocus(isOpen, onClose, inputRef);
  const editor = usePipelineEditor(isOpen, laboratory);
  const {
    config,
    setConfig,
    catalog,
    drafts,
    preview,
    previewStatus,
    available,
    change,
    error,
    setError,
    busy,
    setBusy,
  } = editor;
  if (!isOpen) return null;
  const submit = async (run: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (run) {
        onAddExperiment(await editor.startExperiment());
        onClose();
      } else await editor.saveDraft();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pipeline editor"
      className="editor-overlay"
    >
      <form
        className="editor-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(true);
        }}
      >
        <h2>New experiment</h2>
        <p>
          Choose model features explicitly. Transformations run before final
          feature selection.
        </p>
        {error && <p role="alert">{error}</p>}
        <label>
          Saved drafts
          <select
            value=""
            onChange={(e) => {
              const draft = drafts.find((d) => d.id === e.target.value);
              if (draft) setConfig(draft.configuration);
            }}
          >
            <option value="">Load a draft</option>
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.configuration.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Experiment name
          <input
            ref={inputRef}
            value={config.name}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            value={config.description}
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <PipelineSteps
          catalog={catalog}
          steps={config.steps}
          available={available}
          preview={preview}
          onChange={(steps) => change({ steps })}
        />
        <p role="status">{previewStatus}</p>
        <FeaturePicker
          label="Model features"
          values={config.features}
          available={available(config.steps.length)}
          onChange={(features) => change({ features })}
        />
        {!!preview?.invalidFeatures.length && (
          <p role="alert">
            Unavailable model features: {preview.invalidFeatures.join(', ')}.
            Your selections have been retained.
          </p>
        )}
        <label>
          Model
          <select
            value={config.modelAlgorithm}
            onChange={(e) =>
              change({ modelAlgorithm: e.target.value, hyperparameters: {} })
            }
          >
            {['XGBoost', 'LightGBM', 'CatBoost'].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <p>
          Empty values use native defaults. LightGBM subsample_freq=0 disables
          row sampling.
        </p>
        <ModelParameters catalog={catalog} config={config} change={change} />
        <EarlyStoppingSettings config={config} change={change} />
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit(false)}
        >
          Save draft
        </button>
        <button disabled={busy || !config.features.length}>
          Start experiment
        </button>
      </form>
    </div>
  );
}
