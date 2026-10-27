import { useEffect, useRef, useState } from 'react';
import { usePageFocus } from '../hooks/usePageFocus';
import { ExperimentWorkspace } from './ExperimentWorkspace';
import { EditorConfiguration, Experiment, Laboratory } from '../types/empiric';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { Play } from 'lucide-react';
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
  const [options, setOptions] = useState({
    autoUpdateBest: false,
    earlyStopping: false,
  });
  useEffect(() => {
    if (!laboratory.bestExperimentId)
      setOptions({ autoUpdateBest: false, earlyStopping: false });
  }, [laboratory.bestExperimentId]);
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
      const experiments = await editor.startExperiment(
        laboratory.bestExperimentId ? options : undefined,
      );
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
            {laboratory.bestExperimentId && (
              <div className="execution-options">
                <label>
                  <input
                    type="checkbox"
                    checked={options.autoUpdateBest}
                    disabled={busy}
                    onChange={(event) =>
                      setOptions({
                        ...options,
                        autoUpdateBest: event.target.checked,
                      })
                    }
                  />{' '}
                  Aggiornamento Automatico Best Esperimento
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={options.earlyStopping}
                    disabled={busy}
                    onChange={(event) =>
                      setOptions({
                        ...options,
                        earlyStopping: event.target.checked,
                      })
                    }
                  />{' '}
                  Early Stopping
                </label>
              </div>
            )}
            <p role="status">{editor.previewStatus}</p>
            {!config.features.length && <p>Seleziona almeno una feature.</p>}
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
