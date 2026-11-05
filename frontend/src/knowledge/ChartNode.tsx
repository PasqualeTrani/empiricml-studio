import { useEffect, useRef, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useDiagram } from './DiagramContext';
import type { ShapeFlowNode } from './ShapeNode';
import { useChartAsset } from './useChartAsset';
import { ChartView } from './ChartView';
import { PORTS } from './geometry';
import './charts.css';
export function ChartNode({ data, selected }: NodeProps<ShapeFlowNode>) {
  const diagram = useDiagram();
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  const state = useChartAsset(
    diagram.notebookId || '',
    data.shape.snapshotId,
    true,
    visible,
  );
  return (
    <div
      ref={element}
      className="notebook-chart"
      style={{ borderColor: data.shape.color }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (diagram.interactive) diagram.editChart?.(data.shape);
      }}
    >
      <NodeResizer
        isVisible={selected && diagram.interactive}
        minWidth={320}
        minHeight={260}
        onResizeStart={diagram.begin}
        onResizeEnd={diagram.end}
      />
      {state?.asset ? (
        <ChartView
          key={state.asset.id}
          asset={state.asset}
          notebookId={diagram.notebookId}
        />
      ) : (
        <p role={state?.error ? 'alert' : 'status'}>
          {state?.error || 'Caricamento grafico…'}
        </p>
      )}
      <button
        type="button"
        className="chart-edit nodrag nopan"
        disabled={!diagram.interactive}
        onClick={() => diagram.editChart?.(data.shape)}
      >
        Modifica grafico
      </button>
      {PORTS.map((port) => (
        <span key={port} className={`shape-port port-${port}`} />
      ))}
    </div>
  );
}
