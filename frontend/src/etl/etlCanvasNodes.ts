import type { useEtlDiagram } from './useEtlDiagram';
import type { useEtlAnnotations } from './useEtlAnnotations';

export function etlCanvasNodes(
  state: ReturnType<typeof useEtlDiagram>,
  annotations: ReturnType<typeof useEtlAnnotations>,
  annotationMode: boolean,
) {
  const selectable = !annotationMode || annotations.interactive;
  return [
    ...state.nodes.map((node) => ({
      ...node,
      data: { ...node.data, focusable: selectable },
      style: { pointerEvents: selectable ? undefined : ('none' as const) },
      draggable:
        node.draggable &&
        (!annotationMode ||
          (annotations.interactive && state.isFlowOrigin(node.id))),
      selectable,
    })),
    ...annotations.nodes,
  ];
}
