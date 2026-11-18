import type { RefObject } from 'react';
import type { useTrainingEditor } from './useTrainingEditor';
export function PipelineFields({
  editor,
  readOnly,
  focus,
}: {
  editor: ReturnType<typeof useTrainingEditor>;
  readOnly: boolean;
  focus: RefObject<HTMLInputElement | null>;
}) {
  const { config, change } = editor;
  return (
    <div className="experiment-identity">
      <label>
        Nome
        <input
          ref={focus}
          value={config.name}
          onChange={(e) => change({ name: e.target.value })}
          maxLength={200}
        />
      </label>
      <label>
        Descrizione
        <textarea
          value={config.description}
          onChange={(e) => change({ description: e.target.value })}
        />
      </label>
      <label>
        Dataset di Training
        <select
          value={editor.datasetId}
          onChange={(e) => editor.setDatasetId(e.target.value)}
        >
          <option value="">Seleziona dataset</option>
          {editor.datasets.map((d) => (
            <option key={d.id} value={d.id} disabled={!d.currentVersion?.rows}>
              {d.name}
              {!d.currentVersion?.rows ? ' — Nessun dato utilizzabile' : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        Target
        <select
          value={editor.target}
          disabled={readOnly}
          onChange={(e) => editor.setTarget(e.target.value)}
        >
          <option value="">Seleziona target</option>
          {editor.target &&
            !editor.dataset?.columns.some((c) => c.name === editor.target) && (
              <option value={editor.target}>
                {editor.target} — Non disponibile
              </option>
            )}
          {editor.dataset?.columns.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <label>
        Tipo di problema
        <select
          value={editor.problem}
          disabled={readOnly}
          onChange={(e) =>
            editor.setProblem(e.target.value as 'regression' | 'binary')
          }
        >
          <option value="regression">Regressione</option>
          <option value="binary">Classificazione binaria</option>
        </select>
      </label>
    </div>
  );
}
