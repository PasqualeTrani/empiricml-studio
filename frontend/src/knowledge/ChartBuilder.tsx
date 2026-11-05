import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocus } from '../hooks/useModalFocus';
import { EtlWorkspace } from '../etl/EtlWorkspace';
import { EtlResults } from '../etl/EtlResults';
import { useEtlSources } from '../etl/useEtlSources';
import { useEtlSchemas } from '../etl/useEtlSchemas';
import { useEtlPreview } from '../etl/useEtlPreview';
import { useChartGeneration } from './useChartGeneration';
import { allNodesReachOutput, formatEtlError } from '../etl/etlGraphHelpers';
import type { EtlDefinition, EtlOperation, ProjectDataset } from '../etl/types';
import { ChartFields } from './ChartFields';
import { ChartView } from './ChartView';
import { formatTimestamp } from '../components/formatTimestamp';
import { EMPTY_CHART, type ChartAsset } from './chartTypes';
import { useChartAsset } from './useChartAsset';
import '../etl/etl.css';
import './charts.css';

export function ChartBuilder(props: {
  notebookId: string;
  projectId: string;
  snapshotId?: string;
  onClose: () => void;
  onConfirm: (asset: ChartAsset) => void;
}) {
  const state = useChartAsset(props.notebookId, props.snapshotId);
  const close = useRef<HTMLButtonElement>(null);
  useModalFocus(true, props.onClose, close);
  return createPortal(
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Grafico Notebook"
    >
      <section className="chart-builder">
        <header>
          <h2>{props.snapshotId ? 'Modifica grafico' : 'Aggiungi grafico'}</h2>
          <button ref={close} type="button" onClick={props.onClose}>
            Annulla
          </button>
        </header>
        {props.snapshotId && !state?.asset ? (
          <p role={state?.error ? 'alert' : 'status'}>
            {state?.error || 'Caricamento grafico…'}
          </p>
        ) : (
          <ChartPreparation {...props} initial={state?.asset} />
        )}
      </section>
    </div>,
    document.body,
  );
}

function ChartPreparation({
  notebookId,
  projectId,
  initial,
  onConfirm,
}: {
  notebookId: string;
  projectId: string;
  initial?: ChartAsset;
  onConfirm: (asset: ChartAsset) => void;
}) {
  const { definition, setDefinition, chart, setChart } = useChartDraft(initial);
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [catalog, setCatalog] = useState<EtlOperation[]>([]);
  const [error, setError] = useState('');
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const [selected, setSelected] = useState(definition.output || '');
  const [tab, setTab] = useState(initial ? 'chart' : 'data');
  const versions = JSON.stringify(
    datasets.map((dataset) => [dataset.id, dataset.currentVersionId]),
  );
  useEtlSources(projectId, { setDatasets, setCatalog, setError });
  const schemas = useEtlSchemas('', definition, versions, notebookId);
  const preview = useEtlPreview('', definition, versions, notebookId);
  const { busy, generated, result, generate, invalidate } = useChartGeneration(
    notebookId,
    JSON.stringify({ definition, chart }),
    initial,
    setError,
  );
  const canReuse = reusableSnapshot(initial, definition, chart.kind);
  const output = preparationColumns(initial, definition, schemas.nodes);
  const ready = previewReady(generated, loadedImage);
  return (
    <>
      <div
        role="tablist"
        aria-label="Preparazione grafico"
        className="chart-tabs"
      >
        <button
          role="tab"
          aria-selected={tab === 'data'}
          onClick={() => setTab('data')}
        >
          Prepara i dati
        </button>
        <button
          role="tab"
          aria-selected={tab === 'chart'}
          onClick={() => setTab('chart')}
        >
          Configura il grafico
        </button>
      </div>
      <div className="chart-builder-body">
        {(error || schemas.error) && (
          <p role="alert">
            {formatEtlError(error || schemas.error, definition.nodes)}
          </p>
        )}
        <div hidden={tab !== 'data'}>
          <p>
            Prepara i dati senza salvare un ETL o creare un Dataset. È
            sufficiente anche il solo nodo Estrai.
          </p>
          <EtlWorkspace
            definition={definition}
            onChange={setDefinition}
            catalog={catalog}
            datasets={datasets}
            schemas={schemas.nodes}
            selected={selected}
            onSelect={setSelected}
            previewNodeId={preview.preview?.nodeId}
          />
          <button
            type="button"
            disabled={preview.loading || !schemas.nodes[selected]?.output}
            onClick={() => void preview.submit(null, selected)}
          >
            Anteprima nodo
          </button>
          <EtlResults
            loading={preview.loading}
            error={preview.error}
            preview={preview.preview?.data}
            stale={!!preview.preview && preview.preview.nodeId !== selected}
            runs={[]}
            nodes={definition.nodes}
            previewNodeId={preview.preview?.nodeId || selected}
          />
        </div>
        <div hidden={tab !== 'chart'} className="chart-configuration">
          <ChartFields value={chart} onChange={setChart} columns={output} />
          <ChartPreview
            asset={generated}
            notebookId={notebookId}
            onLoad={() => {
              if (generated) setLoadedImage(generated.id);
            }}
            onError={() => {
              invalidate();
              setLoadedImage(null);
              setError(
                'Impossibile caricare l’immagine; genera una nuova anteprima.',
              );
            }}
          />
        </div>
      </div>
      <ChartActions
        busy={busy}
        canReuse={canReuse}
        canGenerate={allNodesReachOutput(definition)}
        ready={ready}
        hasResult={!!initial || !!result}
        onGenerate={() => {
          setTab('chart');
          void generate();
        }}
        onSaved={() => {
          setLoadedImage(null);
          void generate(true);
        }}
        onConfirm={() => {
          if (generated) onConfirm(generated);
        }}
      />
    </>
  );
}

function previewReady(asset: ChartAsset | null, loadedImage: string | null) {
  if (!asset) return false;
  return asset.snapshot.type !== 'png' || loadedImage === asset.id;
}

function reusableSnapshot(
  initial: ChartAsset | undefined,
  definition: EtlDefinition,
  kind: string,
) {
  if (
    !initial ||
    initial.formatVersion !== 2 ||
    initial.snapshot.type === 'png'
  )
    return false;
  return (
    JSON.stringify(definition) === JSON.stringify(initial.definition) &&
    ['table', 'pivot'].includes(kind)
  );
}

function ChartPreview({
  asset,
  notebookId,
  onLoad,
  onError,
}: {
  asset: ChartAsset | null;
  notebookId: string;
  onLoad: () => void;
  onError: () => void;
}) {
  if (!asset)
    return (
      <p>Genera un’anteprima con tutti i dati prima di inserire il grafico.</p>
    );
  return (
    <div className="chart-preview">
      <ChartView
        key={asset.id}
        asset={asset}
        notebookId={notebookId}
        eager
        onImageLoad={onLoad}
        onImageError={onError}
      />
      <p>
        Fotografia statica · {formatTimestamp(asset.generatedAt)} ·{' '}
        {Object.keys(asset.inputVersions).length} sorgenti
      </p>
    </div>
  );
}

function preparationColumns(
  initial: ChartAsset | undefined,
  definition: EtlDefinition,
  nodes: ReturnType<typeof useEtlSchemas>['nodes'],
) {
  if (
    initial?.formatVersion === 2 &&
    initial.snapshot.type !== 'png' &&
    JSON.stringify(definition) === JSON.stringify(initial.definition)
  )
    return initial.snapshot.schema || [];
  return nodes[definition.output || '']?.output || [];
}

function useChartDraft(initial: ChartAsset | undefined) {
  const [definition, setDefinition] = useState<EtlDefinition>(
    initial?.definition || { version: 2, nodes: [], edges: [], output: null },
  );
  const [chart, setChart] = useState(initial?.chart || EMPTY_CHART);
  return { definition, setDefinition, chart, setChart };
}

function ChartActions({
  busy,
  canReuse,
  canGenerate,
  ready,
  hasResult,
  onGenerate,
  onSaved,
  onConfirm,
}: {
  busy: boolean;
  canReuse: boolean;
  canGenerate: boolean;
  ready: boolean;
  hasResult: boolean;
  onGenerate: () => void;
  onSaved: () => void;
  onConfirm: () => void;
}) {
  return (
    <footer>
      {canReuse && (
        <button type="button" disabled={busy} onClick={onSaved}>
          Anteprima sullo snapshot salvato
        </button>
      )}
      <span role="status">
        {busy
          ? 'Elaborazione completa dei dati…'
          : 'Nessun aggiornamento automatico'}
      </span>
      <button
        type="button"
        disabled={busy || !canGenerate}
        onClick={onGenerate}
      >
        {hasResult ? 'Rigenera' : 'Genera anteprima'}
      </button>
      <button
        type="button"
        className="btn-primary"
        disabled={busy || !ready}
        onClick={onConfirm}
      >
        Inserisci nel Notebook
      </button>
    </footer>
  );
}
