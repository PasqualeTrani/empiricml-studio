import { DragDropProvider } from '@dnd-kit/react';
import { Laboratory } from '../types/empiric';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { CanvasCatalog, PipelineEditor, catalogItems } from './CanvasCatalog';
import { CanvasConfiguration } from './CanvasConfiguration';
import { CanvasSlot, NodeActions, TransformerNode } from './CanvasNodes';
import { CanvasViewport } from './CanvasViewport';
import { BaselineList } from './LaunchSettings';
import { hpoCounts } from './HpoSettings';

export function ExperimentCanvas({
  editor,
  laboratory,
}: {
  editor: PipelineEditor;
  laboratory: Laboratory;
}) {
  const canvas = useExperimentCanvas(editor);
  const { config, change, preview } = editor;
  const baseline = config.editor?.mode === 'baseline';
  const openCatalog = (kind: 'model' | 'target' | 'feature' | 'transformer') =>
    canvas.setCatalog(kind);
  return (
    <>
      <DragDropProvider onDragEnd={canvas.drop}>
        <div className="experiment-workspace">
          {canvas.catalog && (
            <CanvasCatalog
              key={canvas.catalog}
              kind={canvas.catalog}
              items={catalogItems(editor, canvas.catalog)}
              onClose={() => canvas.setCatalog(null)}
              onAdd={(name) => {
                if (canvas.catalog) canvas.add(canvas.catalog, name);
              }}
            />
          )}
          <CanvasViewport>
            <CanvasSlot
              kind="transformer"
              onAdd={() => openCatalog('transformer')}
            >
              {config.steps.map((step, index) => (
                <TransformerNode
                  key={step.id}
                  step={step}
                  index={index}
                  total={config.steps.length}
                  error={
                    preview?.blockedStep?.stepId === step.id
                      ? preview.blockedStep.message
                      : undefined
                  }
                  onEdit={() => canvas.setEditing({ kind: 'step', step })}
                  onRemove={() =>
                    change({
                      steps: config.steps.filter((s) => s.id !== step.id),
                    })
                  }
                  onMove={(offset) => canvas.move(index, index + offset)}
                />
              ))}
            </CanvasSlot>
            <div className="canvas-arrow" aria-hidden="true">
              ↓
            </div>
            <section
              className="canvas-predictor"
              aria-label="Algoritmo Predittivo"
            >
              <h2>Algoritmo Predittivo</h2>
              <div className="canvas-predictor-columns">
                <CanvasSlot kind="feature" onAdd={() => openCatalog('feature')}>
                  {config.features.map((name) => (
                    <article
                      className="canvas-node"
                      key={name}
                      onDoubleClick={() =>
                        canvas.setEditing({ kind: 'feature', name })
                      }
                    >
                      <strong>{name}</strong>
                      {preview?.invalidFeatures.includes(name) && (
                        <p role="alert">Non disponibile</p>
                      )}
                      <NodeActions
                        onEdit={() =>
                          canvas.setEditing({ kind: 'feature', name })
                        }
                        onRemove={() =>
                          change({
                            features: config.features.filter((f) => f !== name),
                          })
                        }
                      />
                    </article>
                  ))}
                </CanvasSlot>
                <CanvasSlot
                  kind="model"
                  disabled={baseline}
                  onAdd={() => openCatalog('model')}
                >
                  {baseline ? (
                    <BaselineList presets={editor.catalog?.baselines || []} />
                  ) : (
                    config.modelAlgorithm && (
                      <article
                        className="canvas-node"
                        onDoubleClick={() =>
                          canvas.setEditing({
                            kind: 'model',
                            name: config.modelAlgorithm!,
                          })
                        }
                      >
                        <strong>{config.modelAlgorithm}</strong>
                        <NodeActions
                          onEdit={() =>
                            canvas.setEditing({
                              kind: 'model',
                              name: config.modelAlgorithm!,
                            })
                          }
                          onRemove={() =>
                            change({
                              modelAlgorithm: null,
                              hyperparameters: {},
                            })
                          }
                        />
                        <SearchSummary editor={editor} />
                      </article>
                    )
                  )}
                </CanvasSlot>
                <CanvasSlot
                  kind="target"
                  disabled={laboratory.problem === 'binary'}
                  onAdd={() => openCatalog('target')}
                >
                  {laboratory.problem === 'binary' ? (
                    <p>Non applicabile ai problemi binari.</p>
                  ) : (
                    config.targetTransform && (
                      <article
                        className="canvas-node"
                        onDoubleClick={() =>
                          canvas.setEditing({
                            kind: 'target',
                            name: config.targetTransform!,
                          })
                        }
                      >
                        <strong>{config.targetTransform}</strong>
                        <NodeActions
                          onEdit={() =>
                            canvas.setEditing({
                              kind: 'target',
                              name: config.targetTransform!,
                            })
                          }
                          onRemove={() => change({ targetTransform: null })}
                        />
                      </article>
                    )
                  )}
                </CanvasSlot>
              </div>
            </section>
          </CanvasViewport>
        </div>
      </DragDropProvider>
      {canvas.editing && (
        <CanvasConfiguration
          editing={canvas.editing}
          editor={editor}
          laboratory={laboratory}
          onClose={() => canvas.setEditing(null)}
        />
      )}
    </>
  );
}
function SearchSummary({ editor }: { editor: PipelineEditor }) {
  const settings = editor.config.editor;
  if (settings?.mode === 'multi-run')
    return (
      <p>
        {settings.parameter || 'Configura parametro'} · {settings.values.length}{' '}
        esperimenti
      </p>
    );
  if (settings?.mode === 'hpo')
    return (
      <p>
        {settings.hpo?.searchType === 'random'
          ? 'Random Search'
          : 'Grid Search'}{' '}
        · {hpoCounts(settings.hpo).trials} esperimenti
      </p>
    );
  return null;
}
