import { useRef } from 'react';
import { usePageFocus } from '../hooks/usePageFocus';
import { ExperimentWorkspace } from './ExperimentWorkspace';
import {
  EditorConfiguration,
  ExperimentComposition,
  Experiment,
  Laboratory,
} from '../types/empiric';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { Play, Network } from 'lucide-react';
import { compositionCounts } from '../hooks/experimentComposition';
interface Props {
  initialConfiguration?: EditorConfiguration;
  laboratory: Laboratory;
  onClose: () => void;
  onAddExperiment: (experiments: Experiment[]) => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
}
export function ExperimentEditorPage({
  initialConfiguration,
  laboratory,
  onClose,
  onAddExperiment,
  onBusyChange,
}: Props) {
  const editor = usePipelineEditor(true, laboratory, initialConfiguration);
  const sending = useRef(false);
  const { config, change, error, busy } = editor;
  const focus = useRef<HTMLInputElement>(null);
  usePageFocus(
    true,
    () => {
      if (!sending.current) onClose();
    },
    focus,
  );
  const counts = compositionCounts(
    config,
    editor.catalog?.baselines?.length || 0,
  );
  const submit = async () => {
    if (sending.current) return;
    sending.current = true;
    onBusyChange?.(true);
    editor.setBusy(true);
    editor.setError('');
    try {
      const experiments = await editor.startExperiment();
      await onAddExperiment(experiments);
      onBusyChange?.(false);
      onClose();
    } catch (e) {
      editor.setError(String(e));
    } finally {
      sending.current = false;
      onBusyChange?.(false);
      editor.setBusy(false);
    }
  };
  return (
    <div
      className="experiment-page"
      role="region"
      aria-label="Editor esperimento"
    >
      <section className="editor-panel experiment-modal">
        <div inert={busy} aria-busy={busy} className="experiment-editable">
          <ExperimentWorkspace editor={editor} laboratory={laboratory}>
            <h1>Crea il tuo Esperimento</h1>
            <p className="experiment-intro">
              Costruisci la tua pipeline di machine learning aggiungendo e
              configurando i componenti.
            </p>
            <div className="experiment-identity">
              <label>
                Nome esperimento
                <input
                  ref={focus}
                  placeholder="Inserisci un nome per il tuo esperimento…"
                  value={config.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <label>
                Descrizione
                <textarea
                  rows={1}
                  placeholder="Descrivi il tuo esperimento (opzionale)…"
                  value={config.description}
                  onChange={(e) => change({ description: e.target.value })}
                />
              </label>
            </div>
          </ExperimentWorkspace>
        </div>
        <form
          className="experiment-footer"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div>
            <Network className="preview-icon" aria-hidden="true" />
            <strong>Anteprima pipeline</strong>
            <p role="status">{editor.previewStatus}</p>
            <p>
              {configuredSections(config, laboratory)} di 4 sezioni configurate
            </p>
            <div className="section-progress" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <span
                  key={index}
                  data-filled={
                    sectionState(config, laboratory)[index] ? 'true' : 'false'
                  }
                />
              ))}
            </div>
            <p>
              {counts.total} esperimenti ·{' '}
              {counts.total * (laboratory.partitionCount ?? laboratory.cvFolds)}{' '}
              valutazioni sui fold
            </p>
            {counts.error && <p role="alert">{counts.error}</p>}
            {error && <p role="alert">{error}</p>}
            {!!editor.preview?.invalidFeatures.length && (
              <p role="alert">
                Feature non disponibili:{' '}
                {editor.preview.invalidFeatures.join(', ')}. Correggi i passaggi
                o le selezioni.
              </p>
            )}
          </div>
          <button type="button" disabled={busy} onClick={onClose}>
            Torna al laboratorio
          </button>
          <button
            className="primary-action"
            disabled={
              busy ||
              !config.features.length ||
              !editor.previewReady ||
              !!editor.preview?.invalidFeatures.length ||
              !counts.valid
            }
          >
            <Play size={18} /> Lancia Esperimento
          </button>
        </form>
      </section>
    </div>
  );
}

function sectionState(
  config: ExperimentComposition,
  laboratory: Laboratory,
): boolean[] {
  return [
    config.steps.length > 0,
    config.features.length > 0,
    config.algorithms.length > 0,
    laboratory.problem !== 'binary' || config.targetTransforms.length > 0,
  ];
}

function configuredSections(
  config: ExperimentComposition,
  laboratory: Laboratory,
): number {
  return sectionState(config, laboratory).filter(Boolean).length;
}
