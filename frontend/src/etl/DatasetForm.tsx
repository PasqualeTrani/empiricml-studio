import { formatTimestamp as timestamp } from '../components/formatTimestamp';
import { useEffect, useState } from 'react';
import { api, post } from '../api';
import { DatasetConfiguration } from './DatasetConfiguration';
import type { DatasetPartition, Etl, ProjectDataset } from './types';
import type { Column } from '../types/empiric';

type Preview = DatasetPartition & {
  columns: Column[];
  rows: Record<string, unknown>[];
};
const megabytes = (bytes: number) =>
  (bytes / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 6 });

export function DatasetForm({
  initial,
  onClose,
  onOpenEtl,
  onOpenDatascript,
}: {
  initial: ProjectDataset;
  onClose: () => void;
  onOpenEtl?: (etl: Etl) => void;
  onOpenDatascript?: (id: string) => void;
}) {
  const [dataset, setDataset] = useState(initial);
  const [tab, setTab] = useState<'tree' | 'preview'>('tree');
  const [tree, setTree] = useState<DatasetPartition[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [configuring, setConfiguring] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<ProjectDataset>(`/project-datasets/${initial.id}`, options),
      api<DatasetPartition[]>(`/project-datasets/${initial.id}/tree`, options),
      api<Preview | null>(`/project-datasets/${initial.id}/preview`, options),
    ]).then(
      ([current, files, sample]) => {
        if (controller.signal.aborted) return;
        setDataset(current);
        setTree(files);
        setPreview(sample);
        setError('');
      },
      (failure) => {
        if (!controller.signal.aborted) setError(String(failure));
      },
    );
    return () => controller.abort();
  }, [initial.id, revision]);
  async function run() {
    setBusy(true);
    try {
      await post(`/project-datasets/${dataset.id}/runs`, {});
      setRevision((r) => r + 1);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="editor-overlay fixed inset-0 z-50 bg-ink-950"
      role="dialog"
      aria-label="Dataset"
    >
      <section className="etl-form w-full h-full overflow-auto p-6 space-y-4">
        <DatasetHeader
          dataset={dataset}
          busy={busy}
          onClose={onClose}
          onOpenDatascript={onOpenDatascript}
          onOpenEtl={onOpenEtl}
          setError={setError}
          onConfigure={() => setConfiguring(true)}
          onRun={() => void run()}
          onRefresh={() => setRevision((r) => r + 1)}
        />
        <DatasetRunStatus dataset={dataset} />
        {error && <p role="alert">{error}</p>}
        <div role="tablist" aria-label="Dataset">
          <button
            role="tab"
            aria-selected={tab === 'tree'}
            onClick={() => setTab('tree')}
          >
            Alberatura
          </button>
          <button
            role="tab"
            aria-selected={tab === 'preview'}
            onClick={() => setTab('preview')}
          >
            Anteprima
          </button>
        </div>
        <div role="tabpanel">
          {tab === 'tree' ? (
            <DatasetTree files={tree} />
          ) : preview ? (
            <>
              <p>{preview.logicalPath} · Prime cinque righe</p>
              <div className="dataset-preview-scroll">
                <table>
                  <thead>
                    <tr>
                      {preview.columns.map((c) => (
                        <th key={c.name}>{c.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, i) => (
                      <tr key={i}>
                        {preview.columns.map((c) => (
                          <td key={c.name}>{String(row[c.name] ?? 'null')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p>Nessuna generazione riuscita.</p>
          )}
        </div>
        {configuring && (
          <DatasetConfiguration
            dataset={dataset}
            onClose={() => setConfiguring(false)}
            onSaved={(current) => {
              setDataset(current);
              setConfiguring(false);
            }}
          />
        )}
      </section>
    </div>
  );
}

function DatasetTree({
  files,
  prefix = '',
}: {
  files: DatasetPartition[];
  prefix?: string;
}) {
  if (!files.length) return <p>Nessuna generazione riuscita.</p>;
  const groups = new Map<string, DatasetPartition[]>();
  for (const file of files) {
    const name = file.logicalPath.slice(prefix.length).split('/')[0];
    groups.set(name, [...(groups.get(name) || []), file]);
  }
  return (
    <ul className="pl-5 space-y-2">
      {[...groups].map(([name, children]) => (
        <li key={name}>
          {name === 'data.parquet' ? (
            <div>
              <strong>data.parquet</strong>
              <dl className="flex flex-wrap gap-6">
                <div>
                  <dt>Data creazione</dt>
                  <dd>{timestamp(children[0].createdAt)}</dd>
                </div>
                <div>
                  <dt>Ultimo aggiornamento</dt>
                  <dd>{timestamp(children[0].updatedAt)}</dd>
                </div>
                <div>
                  <dt>Dimensione (MB)</dt>
                  <dd>{megabytes(children[0].sizeBytes)}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <details>
              <summary>{name}</summary>
              <DatasetTree files={children} prefix={`${prefix}${name}/`} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function DatasetHeader({
  dataset,
  busy,
  onClose,
  onOpenDatascript,
  onOpenEtl,
  setError,
  onConfigure,
  onRun,
  onRefresh,
}: {
  dataset: ProjectDataset;
  busy: boolean;
  onClose: () => void;
  onOpenDatascript?: (id: string) => void;
  onOpenEtl?: (etl: Etl) => void;
  setError: (error: string) => void;
  onConfigure: () => void;
  onRun: () => void;
  onRefresh: () => void;
}) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2>{dataset.name}</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={onConfigure}>Configurazione</button>
          {!!dataset.source.datascriptId && (
            <button
              onClick={() =>
                onOpenDatascript?.(String(dataset.source.datascriptId))
              }
            >
              Apri Datascript
            </button>
          )}
          {!!dataset.source.etlId && (
            <button
              onClick={() => {
                void api<Etl>(`/etls/${dataset.source.etlId}`).then(
                  (etl) => onOpenEtl?.(etl),
                  (failure) => setError(String(failure)),
                );
              }}
            >
              Apri ETL
            </button>
          )}
          <button
            disabled={
              busy ||
              ['queued', 'running'].includes(dataset.operation?.status || '')
            }
            onClick={onRun}
          >
            Genera dati
          </button>
          <button onClick={onRefresh}>Aggiorna</button>
          <button onClick={onClose}>Chiudi</button>
        </div>
      </header>
      <p>{dataset.description}</p>
      <dl className="flex flex-wrap gap-6">
        <div>
          <dt>Dimensione totale (MB)</dt>
          <dd>{megabytes(dataset.sizeBytes || 0)}</dd>
        </div>
        <div>
          <dt>Partizionato</dt>
          <dd>
            {dataset.datasetSettings?.partitionMode &&
            dataset.datasetSettings.partitionMode !== 'none'
              ? 'True'
              : 'False'}
          </dd>
        </div>
        <div>
          <dt>Schedulazione UTC</dt>
          <dd>{dataset.datasetSettings?.cron || 'Manuale'}</dd>
        </div>
        <div>
          <dt>Ultimo aggiornamento riuscito</dt>
          <dd>{timestamp(dataset.dataUpdatedAt)}</dd>
        </div>
        <div>
          <dt>Origine</dt>
          <dd>{dataset.origin === 'etl' ? 'ETL' : 'Datascript'}</dd>
        </div>
      </dl>
    </>
  );
}

function DatasetRunStatus({ dataset }: { dataset: ProjectDataset }) {
  return (
    <>
      {dataset.nextRunAt && (
        <p>Prossima esecuzione: {timestamp(dataset.nextRunAt)}</p>
      )}
      {dataset.operation && (
        <p>
          Ultima esecuzione: {dataset.operation.status}{' '}
          {dataset.operation.error}
        </p>
      )}
    </>
  );
}
