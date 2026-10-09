import { TestTube2 } from 'lucide-react';
import { useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import { Experiment, Laboratory } from '../types/empiric';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { FeaturePicker } from './FeaturePicker';
import { PipelineSteps } from './PipelineSteps';
import { ModelChoice } from './ModelChoice';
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
      aria-label="Editor esperimento"
      className="editor-overlay"
    >
      <form
        className="editor-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(true);
        }}
      >
        <header className="modal-heading">
          <span className="modal-icon">
            <TestTube2 aria-hidden="true" />
          </span>
          <h2>Nuovo Esperimento</h2>
        </header>
        <p>
          Seleziona le feature del modello. Le trasformazioni vengono applicate
          prima della selezione finale.
        </p>
        {error && <p role="alert">{error}</p>}
        <label>
          Bozze salvate
          <select
            value=""
            onChange={(e) => {
              const draft = drafts.find((d) => d.id === e.target.value);
              if (draft) setConfig(draft.configuration);
            }}
          >
            <option value="">Carica una bozza</option>
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.configuration.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nome esperimento
          <input
            ref={inputRef}
            value={config.name}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <label>
          Descrizione
          <textarea
            value={config.description}
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <fieldset className="pipeline-card">
          <legend>Pipeline</legend>
          <PipelineSteps
            catalog={catalog}
            steps={config.steps}
            available={available}
            generated={editor.generated}
            schemaStatus={editor.schemaStatus}
            target={laboratory.targetVariable}
            preview={preview}
            onChange={(steps) => change({ steps })}
          />
          <p role="status">{previewStatus}</p>
          <section
            className="pipeline-model"
            aria-labelledby="pipeline-model-heading"
          >
            <h3 id="pipeline-model-heading">Modello</h3>
            <ModelChoice catalog={catalog} config={config} change={change} />
            <FeaturePicker
              label="Feature del modello"
              values={config.features}
              available={available(config.steps.length)}
              generated={editor.generated(config.steps.length)}
              status={editor.schemaStatus(config.steps.length)}
              onChange={(features) => change({ features })}
            />
            {!!preview?.invalidFeatures.length && (
              <p role="alert">
                Feature del modello non disponibili:{' '}
                {preview.invalidFeatures.join(', ')}. Le selezioni sono state
                conservate.
              </p>
            )}
            <ModelParameters
              catalog={catalog}
              config={config}
              change={change}
            />
            <EarlyStoppingSettings
              config={config}
              change={change}
              enabled={
                !!catalog?.modelMetadata?.[config.modelAlgorithm]?.earlyStopping
              }
            />
          </section>
        </fieldset>
        <footer className="modal-actions">
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit(false)}
          >
            Salva bozza
          </button>
          <button
            className="primary-action"
            disabled={
              busy ||
              !config.features.length ||
              !editor.previewReady ||
              !!preview?.invalidFeatures.length
            }
          >
            Avvia esperimento
          </button>
        </footer>
      </form>
    </div>
  );
}
