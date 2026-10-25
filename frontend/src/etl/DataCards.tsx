import { GitBranch, Table2, Trash2 } from 'lucide-react';
import { ConnectionIcon } from '../components/ConnectionIcon';
import { StatusBadge } from '../components/StatusBadge';
import { formatTimestamp } from '../components/formatTimestamp';
import type { Connector, Etl, ProjectDataset } from './types';

function connectionRows(conn: Connector): [string, string][] {
  const cfg = conn.configuration;
  const secrets = conn.configuredSecrets.length ? 'Configurate' : 'Default';
  if (conn.kind === 's3') {
    return [
      ['Regione', cfg.region || '—'],
      ['Bucket', cfg.bucket || '—'],
      ['Prefisso', cfg.prefix || '—'],
      ['Credenziali', secrets],
    ];
  }
  if (conn.kind === 'local') {
    return [
      ['Origine', cfg.location === 'browser' ? 'Cartella PC' : 'Server'],
      ['Cartella', cfg.directory || '—'],
      ['Tipo', 'File locale'],
      ['Descrizione', conn.description || '—'],
    ];
  }
  if (conn.kind === 'sqlite') {
    return [
      ['Percorso', cfg.path || '—'],
      ['Motore', 'SQLite'],
      ['Modalità', 'Sola lettura'],
      ['Descrizione', conn.description || '—'],
    ];
  }
  if (conn.kind === 'bigquery') {
    return [
      ['Progetto', cfg.project || '—'],
      ['Località', cfg.location || '—'],
      ['Account', secrets],
      ['Descrizione', conn.description || '—'],
    ];
  }
  if (conn.kind === 'snowflake') {
    return [
      ['Account', cfg.account || '—'],
      ['Warehouse', cfg.warehouse || '—'],
      ['Database', cfg.database || '—'],
      ['Utente', cfg.user || '—'],
    ];
  }
  if (conn.kind === 'databricks') {
    return [
      ['Hostname', cfg.hostname || '—'],
      ['Percorso HTTP', cfg.httpPath || '—'],
      ['Credenziali', secrets],
      ['Descrizione', conn.description || '—'],
    ];
  }
  return [
    ['Host', cfg.host || '—'],
    ['Database', cfg.database || cfg.service || '—'],
    ['Porta', cfg.port || '—'],
    ['Utente', cfg.user || '—'],
  ];
}

function MetaRows({ rows }: { rows: [string, string][] }) {
  return (
    <div className="mt-4 pt-3 border-t border-ink-700 space-y-1.5">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 w-20 shrink-0">{label}</span>
          <span className="font-mono text-slate-300 truncate">{value}</span>
        </div>
      ))}
    </div>
  );
}

export function ConnectionCard({
  connector,
  label,
  status,
  onSelect,
  onDelete,
}: {
  connector: Connector;
  label: string;
  status: 'active' | 'error';
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <article
      onClick={onSelect}
      className="card card-hover p-4 transition group animate-slide-up"
    >
      <div className="flex items-start gap-3">
        <ConnectionIcon type={connector.kind} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-100 truncate group-hover:text-primary transition">
            {connector.name}
          </h3>
          <p className="text-xs text-slate-500 capitalize">{label}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <StatusBadge status={status} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1 rounded-md hover:bg-error/10 transition"
            aria-label={`Elimina connettore ${connector.name}`}
            title="Elimina connessione"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <MetaRows rows={connectionRows(connector)} />
    </article>
  );
}

export function DatasetCard({
  dataset,
  sourceName,
  onSelect,
  onDelete,
}: {
  dataset: ProjectDataset;
  sourceName: string;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const opStatus = dataset.operation?.status || '';
  const active = ['queued', 'running'].includes(opStatus);
  const status =
    opStatus === 'failed'
      ? 'error'
      : active || !dataset.currentVersion
        ? 'draft'
        : 'active';
  const rows: [string, string][] = [
    ['Sorgente', sourceName],
    [
      'Dimensioni',
      dataset.currentVersion
        ? `${dataset.currentVersion.rows} righe · ${dataset.currentVersion.columns.length} colonne`
        : 'Nessuna versione pronta',
    ],
    [
      'Dettaglio',
      String(
        dataset.source.query ||
          dataset.source.path ||
          dataset.description ||
          '—',
      ),
    ],
    [
      'Aggiornato',
      dataset.currentVersion
        ? formatTimestamp(dataset.currentVersion.createdAt)
        : formatTimestamp(dataset.updatedAt),
    ],
  ];
  return (
    <article
      onClick={onSelect}
      className="card card-hover p-4 transition group animate-slide-up"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
          <Table2 size={18} className="text-teal-400" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-100 truncate group-hover:text-primary transition">
            {dataset.name}
          </h3>
          <span
            className={`dataset-origin dataset-origin-${dataset.origin} text-xs text-slate-500 truncate block`}
          >
            {dataset.origin === 'connector' ? 'Da connettore' : 'Da ETL'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <StatusBadge status={status} />
          <button
            type="button"
            disabled={active}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1 rounded-md hover:bg-error/10 transition disabled:opacity-30"
            aria-label={`Elimina dataset ${dataset.name}`}
            title="Elimina dataset"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <MetaRows rows={rows} />
      {dataset.operation?.error && (
        <p role="alert" className="text-xs text-error mt-2 truncate">
          {dataset.operation.error}
        </p>
      )}
    </article>
  );
}

export function EtlCard({
  etl,
  datasets,
  onSelect,
  onDelete,
}: {
  etl: Etl;
  datasets: ProjectDataset[];
  onSelect: () => void;
  onDelete: () => void;
}) {
  const sourceNames = etl.definition.nodes
    .filter((n) => n.operation === 'extract')
    .map(
      (n) =>
        datasets.find((d) => d.id === n.parameters.datasetId)?.name || n.label,
    )
    .filter(Boolean);
  const outDs = datasets.find((d) => d.source.etlId === etl.id);
  const outRows = outDs?.currentVersion?.rows;
  const rows: [string, string][] = [
    ['Sorgenti', sourceNames.length ? sourceNames.join(', ') : '—'],
    [
      'Output',
      outRows !== undefined
        ? `${outRows.toLocaleString('it-IT')} righe`
        : etl.latestDatasetId
          ? 'Dataset generato'
          : 'Nessun risultato disponibile',
    ],
    ['Step', `${etl.definition.nodes.length} operazioni`],
    [
      'Pipeline',
      etl.definition.nodes.length > 0
        ? etl.definition.nodes.map((n) => n.label || n.operation).join(' → ')
        : '—',
    ],
  ];
  return (
    <article
      onClick={onSelect}
      className="card card-hover p-4 transition group animate-slide-up"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
          <GitBranch size={18} className="text-amber-400" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-100 truncate group-hover:text-primary transition">
            {etl.name}
          </h3>
          <p className="text-xs text-slate-500 truncate">{etl.filename}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <StatusBadge status={etl.latestDatasetId ? 'active' : 'draft'} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-500 hover:text-error p-1 rounded-md hover:bg-error/10 transition"
            aria-label={`Elimina ETL ${etl.name}`}
            title="Elimina ETL"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <MetaRows rows={rows} />
    </article>
  );
}
