import { AlgorithmConfiguration } from '../types/empiric';
import { PipelineEditor } from './CanvasCatalog';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { CanvasSlot, SheetNode } from './CanvasNodes';
import { hpoCounts } from './HpoSettings';

export function AlgorithmCards({
  editor,
  canvas,
}: {
  editor: PipelineEditor;
  canvas: ReturnType<typeof useExperimentCanvas>;
}) {
  return (
    <CanvasSlot
      kind="model"
      count={editor.config.algorithms.length}
      onAdd={() => canvas.openCatalog('model')}
    >
      {editor.config.algorithms.map((algorithm, index) => (
        <SheetNode
          key={algorithm.id}
          id={algorithm.id}
          kind="model"
          index={index}
          name={
            algorithm.kind === 'baseline'
              ? 'Baseline native'
              : algorithm.modelAlgorithm
          }
          detail={algorithmDetail(
            algorithm,
            editor.catalog?.baselines?.length || 0,
          )}
          onEdit={() =>
            canvas.setEditing(
              algorithm.kind === 'baseline'
                ? { kind: 'baseline', id: algorithm.id }
                : {
                    kind: 'model',
                    name: algorithm.modelAlgorithm,
                    id: algorithm.id,
                  },
            )
          }
        />
      ))}
    </CanvasSlot>
  );
}

function algorithmDetail(
  algorithm: AlgorithmConfiguration,
  baselineCount: number,
) {
  if (algorithm.kind === 'baseline') return `${baselineCount} ricette fisse`;
  const trials = algorithm.search
    ? `${algorithm.search.searchType === 'grid' ? 'Grid' : 'Random'} · ${hpoCounts(algorithm.search).trials} prove`
    : 'Parametri fissi · 1 prova';
  return `${trials} · ${JSON.stringify(algorithm.hyperparameters)}`;
}
