import type { CanvasContext } from './CanvasCatalog';
import { ReactNode } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { CanvasCatalog, PipelineEditor, catalogItems } from './CanvasCatalog';
import { CanvasConfiguration } from './CanvasConfiguration';
import { ExperimentCanvas } from './ExperimentCanvas';

export function ExperimentWorkspace({
  editor,
  laboratory,
  children,
}: {
  editor: PipelineEditor;
  laboratory: CanvasContext;
  children: ReactNode;
}) {
  const canvas = useExperimentCanvas(editor);
  return (
    <ReactFlowProvider>
      <div className="experiment-workspace">
        <div className="experiment-heading">{children}</div>
        <CanvasCatalog
          targetDisabled={laboratory.problem === 'binary'}
          onCategory={(kind) =>
            kind ? canvas.openCatalog(kind) : canvas.setCatalog(null)
          }
          kind={canvas.catalog}
          items={canvas.catalog ? catalogItems(editor, canvas.catalog) : []}
          onAdd={(name) => {
            if (canvas.catalog) canvas.add(canvas.catalog, name);
          }}
        />
        <div className="experiment-main">
          <ExperimentCanvas
            editor={editor}
            laboratory={laboratory}
            canvas={canvas}
          />
        </div>
      </div>
      {canvas.editing && (
        <CanvasConfiguration
          editing={canvas.editing}
          editor={editor}
          laboratory={laboratory}
          onClose={() => canvas.setEditing(null)}
        />
      )}
    </ReactFlowProvider>
  );
}
