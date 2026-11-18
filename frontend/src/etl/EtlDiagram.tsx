import { etlCanvasKeyboard } from './etlCanvasKeyboard';
import { etlCanvasNodes } from './etlCanvasNodes';
import { createPortal } from 'react-dom';
import { etlCanvasEvents } from './etlCanvasEvents';
import { etlCanvasChanges } from './etlCanvasChanges';
import { DiagramContext } from '../knowledge/DiagramContext';
import { EtlAnnotationTools } from './EtlAnnotationTools';
import { ShapeNode } from '../knowledge/ShapeNode';
import { ConnectionEdge } from '../knowledge/ConnectionEdge';
import { AnchorNode } from '../knowledge/AnchorNode';
import { navigationOptions } from '../knowledge/diagramFlow';
import { CATALOG } from '../knowledge/geometry';
import { useEtlAnnotations } from './useEtlAnnotations';
import '../knowledge/knowledge.css';
import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useRef } from 'react';
import { nodeTypes as etlNodeTypes } from './EtlGraphNode';
import { EtlNodeDetails } from './EtlNodeDetails';
import { useEtlDiagram, type EtlDiagramProps } from './useEtlDiagram';

const nodeTypes = { ...etlNodeTypes, shape: ShapeNode, anchor: AnchorNode };
const edgeTypes = { connection: ConnectionEdge };

export function EtlDiagram(props: EtlDiagramProps) {
  const state = useEtlDiagram(props);
  const { onLayout } = props;
  useEffect(() => onLayout?.(state.definition), [onLayout, state.definition]);
  const annotationMode = !!props.annotationMode;
  const annotations = useEtlAnnotations(state, annotationMode);
  const {
    containerRef,
    setFlow,
    contextMenu,
    setContextMenu,
    removeNode,
    nodes,
    edges,
    handleDrop,
  } = state;
  return (
    <DiagramContext.Provider
      value={{
        definition: annotations.projected,
        interactive: annotations.interactive,
        shape: annotations.shape,
        connection: annotations.connection,
        begin: annotations.history.begin,
        end: annotations.history.end,
      }}
    >
      <div
        ref={containerRef}
        className={`etl-diagram ${annotationMode ? 'etl-annotation-mode' : 'etl-transform-mode'}`}
        aria-label="Diagramma ETL"
        tabIndex={0}
        onKeyDownCapture={(event) =>
          etlCanvasKeyboard(event, state, annotations, annotationMode)
        }
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(event) => {
          if (!annotationMode) return handleDrop(event);
          event.preventDefault();
          const kind = CATALOG.find(
            (item) =>
              item.kind ===
              event.dataTransfer.getData('application/knowledge-element'),
          )?.kind;
          if (kind)
            annotations.add(kind, { x: event.clientX, y: event.clientY });
        }}
      >
        <ReactFlow
          nodes={etlCanvasNodes(state, annotations, annotationMode)}
          edges={[...edges, ...annotations.edges]}
          {...(annotationMode ? navigationOptions(annotations.tool) : {})}
          panOnScroll={annotationMode && !annotations.locked}
          zoomOnDoubleClick={false}
          edgeTypes={edgeTypes}
          nodeTypes={nodeTypes}
          connectionMode={ConnectionMode.Loose}
          proOptions={{ hideAttribution: true }}
          deleteKeyCode={null}
          nodesConnectable={false}
          edgesFocusable={false}
          edgesReconnectable={false}
          fitView
          minZoom={0.1}
          onInit={setFlow}
          {...etlCanvasEvents({ state, annotations, annotationMode })}
          {...etlCanvasChanges({ state, annotations, annotationMode })}
        >
          <FitOnAdd
            suspended={!!state.dragging || annotations.locked}
            count={nodes.length}
            layoutKey={JSON.stringify([state.definition.edges, state.geometry])}
          />
          <Background />
          <div inert={annotations.locked}>
            <Controls showInteractive={false} />
          </div>
          <EtlNodeDetails pipelines={props.pipelines} state={state} />
        </ReactFlow>
        {annotationMode &&
          props.annotationTools &&
          createPortal(
            <EtlAnnotationTools annotations={annotations} state={state} />,
            props.annotationTools,
          )}
        {contextMenu && !annotationMode && (
          <div
            className="etl-context-menu"
            role="menu"
            aria-label="Azioni elemento ETL"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                removeNode(contextMenu.id);
                setContextMenu(null);
              }}
            >
              Elimina nodo
            </button>
            {!state.isFlowOrigin(contextMenu.id) && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    state.moveNode(contextMenu.id, -1);
                    setContextMenu(null);
                  }}
                >
                  Sposta prima (Alt+←)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    state.moveNode(contextMenu.id, 1);
                    setContextMenu(null);
                  }}
                >
                  Sposta dopo (Alt+→)
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </DiagramContext.Provider>
  );
}

function FitOnAdd({
  count,
  layoutKey,
  suspended,
}: {
  count: number;
  layoutKey: string;
  suspended: boolean;
}) {
  const { fitView } = useReactFlow();
  const initialized = useNodesInitialized();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  // Switching tools must preserve the user's zoom and pan.
  const fitted = useRef('');
  const layout = JSON.stringify([count, layoutKey, width, height]);
  useEffect(() => {
    if (initialized && count && !suspended && fitted.current !== layout) {
      fitted.current = layout;
      void fitView({
        padding: 0.2,
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 0
          : 150,
      });
    }
  }, [initialized, count, layout, fitView, suspended]);
  return null;
}
