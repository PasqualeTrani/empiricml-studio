import type { CanvasContext } from './CanvasCatalog';
import { useState } from 'react';
import { ManualAlgorithm, HpoSettings } from '../types/empiric';
import { PipelineEditor } from './CanvasCatalog';
import { CanvasDialog } from './CanvasDialog';
import { SearchControls, hpoCounts } from './HpoSettings';
import { AlgorithmFields } from './ModelSettings';

const hiddenControls = [
  'early_stopping',
  'early_stopping_rounds',
  'validation_fraction',
  'od_pval',
  'od_wait',
  'od_type',
  'use_best_model',
];

export function AlgorithmDialog({
  id,
  name,
  editor,
  laboratory,
  onClose,
}: {
  id?: string;
  name: string;
  editor: PipelineEditor;
  laboratory: CanvasContext;
  onClose: () => void;
}) {
  const [local, setLocal] = useState<ManualAlgorithm>(() => {
    const existing = editor.config.algorithms.find((a) => a.id === id);
    return existing?.kind === 'manual'
      ? structuredClone(existing)
      : {
          id: crypto.randomUUID(),
          kind: 'manual',
          modelAlgorithm: name,
          hyperparameters: {},
        };
  });
  const parameters = (editor.catalog?.models[name] || []).filter(
    (p) => !hiddenControls.includes(p.name),
  );
  const search: HpoSettings = local.search || {
    parameters: [],
    searchType: 'grid',
    randomSeed: 0,
    primaryMetric: null,
  };
  return (
    <CanvasDialog
      title={name}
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
        if (local.search && !hpoCounts(local.search).valid) return;
        editor.change({
          algorithms: id
            ? editor.config.algorithms.map((a) => (a.id === id ? local : a))
            : [...editor.config.algorithms, local],
        });
        onClose();
      }}
    >
      {local.baselinePresetId ? (
        <p>Ricetta baseline: {local.baselinePresetId}. Parametri fissi.</p>
      ) : (
        <>
          <p>{parameterInstructions(editor.singleModel)}</p>
          <AlgorithmFields
            algorithm={local}
            search={search}
            parameters={parameters}
            fixedOnly={editor.singleModel}
            onChange={setLocal}
          />
          {local.search && (
            <>
              <SearchControls
                settings={search}
                laboratory={laboratory}
                onChange={(value) => setLocal({ ...local, search: value })}
              />
              {!hpoCounts(search).valid && (
                <p role="alert">
                  Inserisci candidati distinti e completa la ricerca entro i
                  limiti indicati.
                </p>
              )}
            </>
          )}
        </>
      )}
    </CanvasDialog>
  );
}

function parameterInstructions(single = false) {
  return single
    ? 'Usa i valori predefiniti o un valore fisso per ogni parametro.'
    : 'Usa i valori predefiniti, un valore fisso o una lista di candidati per ogni parametro.';
}
