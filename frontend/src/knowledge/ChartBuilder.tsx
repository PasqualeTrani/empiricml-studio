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
  const [definition, setDefinition] = useState<EtlDefinition>(
    initial?.definition || { version: 2, nodes: [], edges: [], output: null },
  );
  const [chart, setChart] = useState(initial?.chart || EMPTY_CHART);
  const [datasets, setDatasets] = useState<ProjectDataset[]>([]);
  const [catalog, setCatalog] = useState<EtlOperation[]>([]);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(definition.output || '');
  const [tab, setTab] = useState(initial ? 'chart' : 'data');
  const versions = JSON.stringify(
    datasets.map((dataset) => [dataset.id, dataset.currentVersionId]),
  );
  useEtlSources(projectId, { setDatasets, setCatalog, setError });
  const schemas = useEtlSchemas('', definition, versions, notebookId);
  const preview = useEtlPreview('', definition, versions, notebookId);
  const { busy, generated, result, generate } = useChartGeneration(
    notebookId,
    JSON.stringify({ definition, chart }),
    initial,
    setError,
  );
  const output = definition.output
    ? schemas.nodes[definition.output]?.output || []
    : [];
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
            annotations={false}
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
          <div className="chart-preview">
            {generated ? (
              <ChartView key={generated.id} asset={generated} />
            ) : (
              <p>
                Genera un’anteprima con tutti i dati prima di inserire il
                grafico.
              </p>
            )}
            {generated && (
              <p>
                Fotografia statica · {formatTimestamp(generated.generatedAt)} ·{' '}
                {Object.keys(generated.inputVersions).length} sorgenti
              </p>
            )}
          </div>
        </div>
      </div>
      <footer>
        <span role="status">
          {busy
            ? 'Elaborazione completa dei dati…'
            : 'Nessun aggiornamento automatico'}
        </span>
        <button
          type="button"
          disabled={busy || !allNodesReachOutput(definition)}
          onClick={() => {
            setTab('chart');
            void generate();
          }}
        >
          {initial || result ? 'Rigenera' : 'Genera anteprima'}
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || !generated}
          onClick={() => {
            if (generated) onConfirm(generated);
          }}
        >
          Inserisci nel Notebook
        </button>
      </footer>
    </>
  );
}
