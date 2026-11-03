import { useState } from 'react';
import { CanvasEditing } from './CanvasConfiguration';
import { CanvasDialog } from './CanvasDialog';
import { PipelineEditor } from './CanvasCatalog';

export function SelectionConfiguration({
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
    : [
        'Nessuna trasformazione',
        ...(editor.catalog?.targetTransforms || []).map((t) => t.name),
      ];
  const column = (editor.preview?.columns || editor.dataset?.columns)?.find(
    (c) => c.name === editing.name,
  );
  return (
    <CanvasDialog
      title={editing.name}
      onClose={onClose}
      onConfirm={() => {
        updateSelection(editor, editing, selection);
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
          Alternativa indipendente applicata al target originale. Dominio:{' '}
          {editor.catalog?.targetTransforms?.find((t) => t.name === selection)
            ?.domain || 'Target originale, nessuna trasformazione'}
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
      {(feature || editing.mode === 'edit') && (
        <button
          type="button"
          onClick={() => {
            updateSelection(editor, editing);
            onClose();
          }}
        >
          Rimuovi
        </button>
      )}
    </CanvasDialog>
  );
}

function updateSelection(
  editor: PipelineEditor,
  editing: Extract<CanvasEditing, { kind: 'feature' | 'target' }>,
  next?: string,
) {
  const feature = editing.kind === 'feature';
  const values = feature
    ? editor.config.features
    : editor.config.targetTransforms.map(
        (name) => name ?? 'Nessuna trasformazione',
      );
  const updated =
    next === undefined
      ? values.filter((name) => name !== editing.name)
      : editing.kind === 'target' && editing.mode === 'add'
        ? [...values, next]
        : values.map((name) => (name === editing.name ? next : name));
  const distinct = [...new Set(updated)];
  editor.change(
    feature
      ? { features: distinct }
      : {
          targetTransforms: distinct.map((name) =>
            name === 'Nessuna trasformazione' ? null : name,
          ),
        },
  );
}
