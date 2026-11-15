import { useRef } from 'react';
import { useTestDatasetAttachment } from '../hooks/useTestDatasetAttachment';
import { useModalFocus } from '../hooks/useModalFocus';
import { Laboratory } from '../types/empiric';
import { TestDatasetPicker } from './TestDatasetPicker';

export function TestDatasetModal({
  laboratory,
  onClose,
  onAttached,
}: {
  laboratory: Laboratory;
  onClose: () => void;
  onAttached: (laboratory: Laboratory) => void;
}) {
  const {
    readMode,
    setReadMode,
    datasetId,
    setDatasetId,
    error,
    busy,
    locked,
    attach,
  } = useTestDatasetAttachment(laboratory.id, onAttached);
  const focus = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (!locked) onClose();
  };
  useModalFocus(true, close, focus);

  return (
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Aggiungi test set"
    >
      <form
        className="editor-panel canvas-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void attach();
        }}
      >
        <header>
          <h2>Aggiungi test set · {laboratory.name}</h2>
          <button ref={focus} type="button" disabled={locked} onClick={close}>
            Annulla
          </button>
        </header>
        <div className="canvas-dialog-body">
          <fieldset disabled={busy}>
            <TestDatasetPicker
              projectId={laboratory.projectId}
              trainingId={laboratory.datasetId}
              readMode={readMode}
              onReadMode={setReadMode}
              value={datasetId}
              onChange={setDatasetId}
            />
          </fieldset>
          <p>
            I nuovi esperimenti includeranno una valutazione automatica sul test
            set. Gli esperimenti già avviati restano invariati.
          </p>
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">Associazione in corso…</p>}
        </div>
        <footer>
          <button className="primary-action" disabled={!datasetId || locked}>
            Associa test set
          </button>
        </footer>
      </form>
    </div>
  );
}
