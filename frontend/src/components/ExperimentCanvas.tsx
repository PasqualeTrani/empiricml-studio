import { Laboratory } from '../types/empiric';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { PipelineEditor } from './CanvasCatalog';
import { CanvasSlot, NodeActions, TransformerNode } from './CanvasNodes';
import { CanvasViewport } from './CanvasViewport';
import { AlgorithmCards } from './AlgorithmCards';

export function ExperimentCanvas({
  editor,
  laboratory,
  canvas,
}: {
  editor: PipelineEditor;
  laboratory: Laboratory;
  canvas: ReturnType<typeof useExperimentCanvas>;
}) {
  const { config, change, preview } = editor;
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
            error={
              preview?.blockedStep?.stepId === step.id
                ? preview.blockedStep.message
                : undefined
            }
            onEdit={() => canvas.setEditing({ kind: 'step', step })}
          />
        ))}
      </CanvasSlot>
      <CanvasSlot
        kind="feature"
        count={config.features.length}
        onAdd={() => canvas.openCatalog('feature')}
      >
        {config.features.map((name) => (
          <article
            className="canvas-node"
            key={name}
            onDoubleClick={() => canvas.setEditing({ kind: 'feature', name })}
          >
            <strong>{name}</strong>
            {preview?.invalidFeatures.includes(name) && (
              <p role="alert">Non disponibile</p>
            )}
            <NodeActions
              onEdit={() => canvas.setEditing({ kind: 'feature', name })}
              onRemove={() =>
                change({ features: config.features.filter((f) => f !== name) })
              }
            />
          </article>
        ))}
      </CanvasSlot>
      <AlgorithmCards editor={editor} canvas={canvas} />
      <CanvasSlot
        kind="target"
        populated={config.targetTransforms.length > 0}
        revision={JSON.stringify(config.targetTransforms)}
        count={Math.max(1, config.targetTransforms.length)}
        disabled={laboratory.problem === 'binary'}
        onAdd={() => canvas.openCatalog('target')}
      >
        {laboratory.problem === 'binary' ? (
          <p>Target originale · Non applicabile ai problemi binari.</p>
        ) : config.targetTransforms.length ? (
          config.targetTransforms.map((target) => {
            const name = target ?? 'Nessuna trasformazione';
            return (
              <article
                className="canvas-node"
                key={name}
                onDoubleClick={() =>
                  canvas.setEditing({ kind: 'target', name })
                }
              >
                <strong>{name}</strong>
                <NodeActions
                  onEdit={() => canvas.setEditing({ kind: 'target', name })}
                  onRemove={() =>
                    change({
                      targetTransforms: config.targetTransforms.filter(
                        (t) => t !== target,
                      ),
                    })
                  }
                />
              </article>
            );
          })
        ) : (
          <p>Target originale</p>
        )}
      </CanvasSlot>
    </CanvasViewport>
  );
}
