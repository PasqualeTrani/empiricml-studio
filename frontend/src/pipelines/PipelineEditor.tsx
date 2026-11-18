import { usePageFocus } from '../hooks/usePageFocus';
import { useRef, useState } from 'react';
import { PipelineFields } from './PipelineFields';
import { usePipelineSave, canTrain } from './usePipelineSave';
import { ExperimentWorkspace } from '../components/ExperimentWorkspace';
import {
  DatasetSettingsFields,
  type DatasetSettings,
} from '../etl/DatasetSettings';
import { useTrainingEditor } from './useTrainingEditor';
import { PipelineHistory } from './PipelineHistory';
import { activeRun, type Pipeline, type PipelineSource } from './types';
import './pipelines.css';

export function PipelineEditor({
  projectId,
  initial,
  source,
  onClose,
  onLaunched,
  onBusyChange,
}: {
  projectId: string;
  initial?: Pipeline;
  source?: PipelineSource;
  onClose: () => void;
  onLaunched: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const editor = useTrainingEditor(projectId, initial, source);
  const [settings, setSettings] = useState<DatasetSettings>({
    partitionMode: 'time',
    granularity: initial?.granularity || 'day',
    cron: initial?.cron || null,
  });
  const sending = useRef(false);
  const focus = useRef<HTMLInputElement>(null);
  usePageFocus(
    true,
    () => {
      if (!sending.current) onClose();
    },
    focus,
  );
  const { busy } = editor;
  const disabled = busy || activeRun(saved?.operation?.status);
  const valid = canTrain(editor);
  const save = usePipelineSave({
    projectId,
    source,
    editor,
    settings,
    saved,
    setSaved,
    sending,
    disabled,
    onLaunched,
    onBusyChange,
  });
  const context = { problem: editor.problem, targetVariable: editor.target };
  return (
    <div
      className="experiment-page pipeline-page"
      aria-label="Editor pipeline"
      data-preview-ready={editor.previewReady}
    >
      <section className="editor-panel experiment-modal">
        <div className="experiment-editable" inert={disabled}>
          <ExperimentWorkspace
            editor={{ ...editor, busy: disabled, readOnly: !!source }}
            laboratory={context}
          >
            <h1>{saved ? 'Modifica Pipeline' : 'Crea Pipeline'}</h1>
            <PipelineFields editor={editor} readOnly={!!source} focus={focus} />
            <details className="pipeline-schedule">
              <summary>
                Schedulazione UTC
                {settings.cron ? ` · ${settings.cron}` : ' · Manuale'}
              </summary>
              <DatasetSettingsFields
                value={settings}
                onChange={(value) =>
                  setSettings({ ...value, partitionMode: 'time' })
                }
                temporalOnly
              />
              {settings.cron && (
                <p>
                  La pipeline controllerà in esclusiva il dataset e sostituirà
                  la sua schedulazione. Il partizionamento sarà temporale; le
                  partizioni precedenti resteranno nello storico. Disattivando
                  la schedulazione, il dataset tornerà manuale.
                </p>
              )}
            </details>
            {source && (
              <p>
                Configurazione ereditata dall’esperimento. Il training userà
                l’ultima partizione disponibile del dataset scelto.
              </p>
            )}
          </ExperimentWorkspace>
        </div>
        {saved && (
          <PipelineHistory
            id={saved.id}
            revision={saved.revision}
            latest={saved.latestSuccessfulRunId}
          />
        )}
        <div className="experiment-footer">
          <div>
            {editor.error && <p role="alert">{editor.error}</p>}
            {editor.preview?.invalidFeatures.length ? (
              <p role="alert">
                Feature non disponibili:{' '}
                {editor.preview.invalidFeatures.join(', ')}
              </p>
            ) : null}
            {!editor.previewReady && editor.target && (
              <p role="status">{editor.previewStatus}</p>
            )}
          </div>
          <button disabled={busy} onClick={onClose}>
            {source ? 'Torna al laboratorio' : 'Annulla'}
          </button>
          {saved && (
            <button
              disabled={disabled || !valid}
              onClick={() => void save(false)}
            >
              Salva
            </button>
          )}
          <button
            className="primary-action"
            disabled={disabled || !valid}
            onClick={() => void save(true)}
          >
            Lancia Training
          </button>
        </div>
      </section>
    </div>
  );
}
