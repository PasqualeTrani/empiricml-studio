import { Laboratory } from '../types/empiric';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { PipelineEditor } from './CanvasCatalog';
import { CanvasSlot, SheetNode, TransformerNode } from './CanvasNodes';
import { CanvasViewport } from './CanvasViewport';
import { AlgorithmCards } from './AlgorithmCards';
import { ExperimentIcon } from './ExperimentIcon';

export function ExperimentCanvas({
  editor,
  laboratory,
  canvas,
}: {
  editor: PipelineEditor;
  laboratory: Laboratory;
  canvas: ReturnType<typeof useExperimentCanvas>;
}) {
  const { config, preview } = editor;
  return (
    <CanvasViewport>
      <CanvasSlot
        kind="transformer"
        count={config.steps.length}
        onAdd={() => canvas.openCatalog('transformer')}
      >
        {config.steps.map((step, index) => (
          <TransformerNode
            key={step.id}
            step={step}
            index={index}
            status={editor.schemaStatus(index + 1)}
            error={
              preview?.blockedStep?.stepId === step.id
                ? preview.blockedStep.message
                : undefined
            }
            onEdit={() => canvas.setEditing({ kind: 'step', step })}
          />
        ))}
      </CanvasSlot>
      <GroupArrow
        visible={!!config.steps.length && !!config.features.length}
        className="transformer-feature-arrow"
      />
      <CanvasSlot
        kind="feature"
        count={config.features.length}
        onAdd={() => canvas.openCatalog('feature')}
      >
        {canvas.featureOrder.map((name, index) => (
          <SheetNode
            key={name}
            id={name}
            kind="feature"
            index={index}
            name={name}
            detail={`${(preview?.columns || editor.dataset?.columns)?.find((c) => c.name === name)?.type || 'Non disponibile'} · ${editor.generated(config.steps.length).includes(name) ? 'Generata' : 'Originale'}`}
            error={
              preview?.invalidFeatures.includes(name)
                ? 'Non disponibile'
                : undefined
            }
            onEdit={() => canvas.setEditing({ kind: 'feature', name })}
          />
        ))}
      </CanvasSlot>
      <GroupArrow
        visible={!!config.features.length && !!config.algorithms.length}
        className="feature-model-arrow"
      />
      <div className="sheet-model-column">
        <AlgorithmCards editor={editor} canvas={canvas} />
        <div className="target-connector">
          <GroupArrow
            visible={!!config.algorithms.length}
            className="target-model-arrow"
          />
          <span>Alternative target</span>
        </div>
        <CanvasSlot
          kind="target"
          count={config.targetTransforms.length}
          disabled={laboratory.problem === 'binary'}
          onAdd={() => canvas.openCatalog('target')}
        >
          {config.targetTransforms.length ? (
            config.targetTransforms.map((target, index) => (
              <SheetNode
                key={target ?? 'original'}
                id={target ?? 'original'}
                kind="target"
                index={index}
                name={target ?? 'Nessuna trasformazione'}
                detail={
                  editor.catalog?.targetTransforms?.find(
                    (t) => t.name === target,
                  )?.domain || 'Target originale'
                }
                onEdit={() =>
                  canvas.setEditing({
                    kind: 'target',
                    name: target ?? 'Nessuna trasformazione',
                    mode: 'edit',
                  })
                }
              />
            ))
          ) : (
            <div className="original-target">
              <ExperimentIcon name="OriginalTarget" size={64} />
              <strong>Target originale</strong>
            </div>
          )}
          {laboratory.problem === 'binary' && (
            <p>Non applicabile ai problemi binari.</p>
          )}
        </CanvasSlot>
      </div>
    </CanvasViewport>
  );
}
function GroupArrow({
  visible,
  className,
}: {
  visible: boolean;
  className: string;
}) {
  return (
    <div className={`group-connector ${className}`}>
      {visible && (
        <svg className="group-arrow" viewBox="0 0 60 24" aria-hidden="true">
          <path
            d="M2 12H54M46 4L54 12L46 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      )}
    </div>
  );
}
