import { ReactNode } from 'react';
import {
  DragDropProvider,
  KeyboardSensor,
  PointerSensor,
} from '@dnd-kit/react';
import { useExperimentCanvas } from '../hooks/useExperimentCanvas';
import { Laboratory } from '../types/empiric';
import { CanvasCatalog, PipelineEditor, catalogItems } from './CanvasCatalog';
import { CanvasConfiguration } from './CanvasConfiguration';
import { ExperimentCanvas } from './ExperimentCanvas';

// Enter activates cards. Space owns keyboard dragging, without double activation.
const sensors = [
  PointerSensor,
  KeyboardSensor.configure({
    keyboardCodes: {
      ...KeyboardSensor.defaults.keyboardCodes,
      start: ['Space'],
      end: ['Space', 'Tab'],
    },
  }),
];

export function ExperimentWorkspace({
  editor,
  laboratory,
  children,
}: {
  editor: PipelineEditor;
  laboratory: Laboratory;
  children: ReactNode;
}) {
  const canvas = useExperimentCanvas(editor);
  return (
    <DragDropProvider sensors={sensors} onDragEnd={canvas.drop}>
      <div className="experiment-workspace">
        <CanvasCatalog
          targetDisabled={laboratory.problem === 'binary'}
          onCategory={(kind) =>
            kind ? canvas.openCatalog(kind) : canvas.setCatalog(null)
          }
          kind={canvas.catalog}
          hidden={!canvas.catalogVisible}
          onToggle={() => canvas.setCatalogVisible(!canvas.catalogVisible)}
          query={canvas.catalogQuery}
          onQueryChange={canvas.setCatalogQuery}
          items={canvas.catalog ? catalogItems(editor, canvas.catalog) : []}
          onAdd={(name) => {
            if (canvas.catalog) canvas.add(canvas.catalog, name);
          }}
        />
        <div className="experiment-main">
          {children}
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
    </DragDropProvider>
  );
}
