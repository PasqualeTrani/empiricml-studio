import { PipelineEditor } from './CanvasCatalog';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { CanvasSlot, NodeActions } from './CanvasNodes';
import { hpoCounts } from './HpoSettings';

export function AlgorithmCards({
  editor,
  canvas,
}: {
  editor: PipelineEditor;
  canvas: ReturnType<typeof useExperimentCanvas>;
}) {
  const { config, change } = editor;
  const removeAlgorithm = (id: string) =>
    change({ algorithms: config.algorithms.filter((a) => a.id !== id) });
  return (
    <CanvasSlot
      kind="model"
      count={config.algorithms.reduce(
        (sum, a) =>
          sum +
          (a.kind === 'baseline' ? editor.catalog?.baselines?.length || 0 : 1),
        0,
      )}
      action={
        !config.algorithms.some((a) => a.kind === 'baseline') && (
          <button
            type="button"
            className="add-baseline"
            onClick={() =>
              change({
                algorithms: [
                  ...config.algorithms,
                  { kind: 'baseline', id: crypto.randomUUID() },
                ],
              })
            }
          >
            Aggiungi baseline
          </button>
        )
      }
      onAdd={() => canvas.openCatalog('model')}
    >
      {config.algorithms.map((algorithm) =>
        algorithm.kind === 'baseline' ? (
          <div key={algorithm.id} className="baseline-battery">
            <header>
              <strong>Baseline native</strong>
              <button
                type="button"
                onClick={() => removeAlgorithm(algorithm.id)}
              >
                Rimuovi baseline
              </button>
            </header>
            <div className="baseline-recipes">
              {editor.catalog?.baselines?.map((preset) => (
                <article className="canvas-node" key={preset.id}>
                  <strong>{preset.modelAlgorithm}</strong>
                  <small>{preset.id}</small>
                  <details>
                    <summary>Parametri fissi</summary>
                    <pre>
                      {JSON.stringify(preset.parameters || {}, null, 2)}
                    </pre>
                  </details>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <article
            key={algorithm.id}
            className="canvas-node"
            onDoubleClick={() =>
              canvas.setEditing({
                kind: 'model',
                name: algorithm.modelAlgorithm,
                id: algorithm.id,
              })
            }
          >
            <div>
              <strong>{algorithm.modelAlgorithm}</strong>
              <small>
                {algorithm.search
                  ? `${algorithm.search.searchType === 'grid' ? 'Grid' : 'Random'} · ${hpoCounts(algorithm.search).trials} prove`
                  : 'Parametri fissi · 1 prova'}
              </small>
            </div>
            <NodeActions
              onEdit={() =>
                canvas.setEditing({
                  kind: 'model',
                  name: algorithm.modelAlgorithm,
                  id: algorithm.id,
                })
              }
              onRemove={() => removeAlgorithm(algorithm.id)}
            />
          </article>
        ),
      )}
    </CanvasSlot>
  );
}
