import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import {
  accessLocalFolder,
  cancelledPicker,
  isBrowserConnector,
} from './localFiles';
import { LocalFolderPicker } from './LocalFolderPicker';
import { SourceBrowser } from './SourceBrowser';
import type { Connector, ConnectorCatalog, EtlJob } from './types';

const labels: Record<string, string> = {
  host: 'Host',
  port: 'Porta',
  service: 'Nome servizio',
  directory: 'Cartella sorgente',
  dialect: 'Dialetto SQL',
  path: 'Database SQLite del progetto',
  project: 'Progetto cloud',
  location: 'Località',
  serviceAccount: 'JSON account di servizio',
  account: 'Account',
  user: 'Utente',
  warehouse: 'Warehouse',
  database: 'Database',
  schema: 'Schema',
  role: 'Ruolo',
  password: 'Password',
  privateKey: 'Chiave privata PEM',
  hostname: 'Hostname',
  httpPath: 'Percorso HTTP',
  token: 'Token',
  region: 'Regione',
  bucket: 'Bucket',
  prefix: 'Prefisso consentito',
  accessKeyId: 'Access key ID',
  secretAccessKey: 'Secret access key',
};

export function ConnectorForm({
  projectId,
  catalog,
  initial,
  onSaved,
  onClose,
  onTested,
}: {
  projectId: string;
  catalog: ConnectorCatalog[];
  initial?: Connector;
  onSaved: () => void;
  onClose: () => void;
  onTested?: (connectorId: string, status: 'active' | 'error') => void;
}) {
  const [kind, setKind] = useState(initial?.kind || 'local');
  const [configuration, setConfiguration] = useState(
    initial?.configuration || defaultConfiguration('local'),
  );
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState<EtlJob | null>(null);
  const focus = useRef<HTMLInputElement>(null);
  const close = () => {
    if (!busy) onClose();
  };
  useModalFocus(true, close, focus);

  useEffect(() => {
    if (!test || !['queued', 'running'].includes(test.status)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api<EtlJob>(`/jobs/${test.id}`, { signal: controller.signal })
        .then((next) => {
          setTest(next);
          if (initial && next.status === 'completed') {
            onTested?.(initial.id, 'active');
          } else if (initial && next.status === 'failed') {
            onTested?.(initial.id, 'error');
          }
        })
        .catch((failure) => {
          if (!controller.signal.aborted) setError(String(failure));
        });
    }, 1000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [test, initial, onTested]);

  const entry = catalog.find((item) => item.kind === kind);
  const fields = entry?.fields.filter(
    (name) =>
      kind !== 'sql' ||
      !['database', 'service'].includes(name) ||
      name === (configuration.dialect === 'oracle' ? 'service' : 'database'),
  );
  const testing = !!test && ['queued', 'running'].includes(test.status);

  async function verifyConnection() {
    if (!initial || busy || testing) return;
    setBusy(true);
    setError('');
    try {
      if (isBrowserConnector({ ...initial, kind, configuration })) {
        await accessLocalFolder(configuration);
        setTest({
          id: initial.id,
          status: 'completed',
          error: null,
          createdAt: new Date().toISOString(),
          result: { message: 'Accesso alla cartella del PC verificato' },
        });
        onTested?.(initial.id, 'active');
      } else {
        setTest(await post<EtlJob>(`/connectors/${initial.id}/tests`, {}));
      }
    } catch (failure) {
      if (!cancelledPicker(failure)) {
        setError(String(failure));
        onTested?.(initial.id, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="editor-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Configura connettore"
    >
      <form
        className="editor-panel canvas-dialog etl-form relative w-full max-w-xl card border-ink-600 shadow-2xl animate-slide-up max-h-[90vh] flex flex-col"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          const data = new FormData(event.currentTarget);
          if (kind === 'local' && configuration.location !== 'browser') {
            setError('Seleziona una cartella sul tuo PC.');
            setBusy(false);
            return;
          }
          const body = {
            name: data.get('name'),
            description: data.get('description'),
            kind,
            configuration,
            secrets,
          };
          try {
            if (initial)
              await api(`/connectors/${initial.id}`, {
                method: 'PUT',
                body: JSON.stringify(body),
              });
            else await post(`/projects/${projectId}/connectors`, body);
            onSaved();
          } catch (failure) {
            setError(String(failure));
          } finally {
            setBusy(false);
          }
        }}
      >
        <header className="flex items-start justify-between px-6 py-4 border-b border-ink-700">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {initial ? 'Modifica connettore' : 'Nuovo connettore'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Connetti una fonte dati al tuo progetto
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Chiudi"
            className="text-slate-400 hover:text-slate-200 p-1 rounded-md hover:bg-ink-700 transition"
          >
            <X size={18} />
          </button>
        </header>
        <div className="canvas-dialog-body px-6 py-5 overflow-y-auto flex-1 space-y-4">
          <fieldset disabled={busy} className="space-y-4">
            <label className="block text-sm font-medium text-slate-300">
              Nome
              <input
                ref={focus}
                name="name"
                minLength={3}
                required
                defaultValue={initial?.name}
                className="input mt-1.5"
              />
            </label>
            <label className="block text-sm font-medium text-slate-300">
              Descrizione
              <textarea
                name="description"
                defaultValue={initial?.description}
                className="input mt-1.5 resize-none"
                rows={2}
              />
            </label>
            <label className="block text-sm font-medium text-slate-300">
              Tipo connettore
              <select
                value={kind}
                disabled={!!initial}
                className="input mt-1.5"
                onChange={(event) => {
                  setKind(event.target.value);
                  setConfiguration(defaultConfiguration(event.target.value));
                  setSecrets({});
                }}
              >
                {catalog.map((item) => (
                  <option key={item.kind} value={item.kind}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {fields?.map((name) =>
              kind === 'local' && name === 'directory' ? (
                <LocalFolderPicker
                  key={name}
                  configuration={configuration}
                  onChange={setConfiguration}
                />
              ) : ['path', 'directory'].includes(name) ? (
                <div key={name} className="etl-field">
                  <span>{labels[name]}</span>
                  <SourceBrowser
                    value={configuration[name] || ''}
                    files={name === 'path'}
                    onChange={(value) =>
                      setConfiguration({ ...configuration, [name]: value })
                    }
                  />
                </div>
              ) : (
                <label
                  key={name}
                  className="block text-sm font-medium text-slate-300"
                >
                  {labels[name] || name}
                  {name === 'dialect' ? (
                    <select
                      value={configuration[name] || ''}
                      className="input mt-1.5"
                      onChange={(event) =>
                        setConfiguration({
                          ...configuration,
                          [name]: event.target.value,
                          port: ports[event.target.value] || '',
                        })
                      }
                    >
                      <option value="">Scegli dialetto</option>
                      {[
                        ['postgres', 'PostgreSQL'],
                        ['mysql', 'MySQL'],
                        ['tsql', 'SQL Server'],
                        ['oracle', 'Oracle'],
                      ].map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={configuration[name] || ''}
                      className="input mt-1.5"
                      onChange={(event) =>
                        setConfiguration({
                          ...configuration,
                          [name]: event.target.value,
                        })
                      }
                    />
                  )}
                </label>
              ),
            )}
            {entry?.secrets.map((name) => (
              <label
                key={name}
                className="block text-sm font-medium text-slate-300"
              >
                {labels[name] || name}
                {initial?.configuredSecrets.includes(name) && ' · configurato'}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={secrets[name] || ''}
                  className="input mt-1.5"
                  placeholder={
                    initial?.configuredSecrets.includes(name)
                      ? 'Lascia invariato per conservare'
                      : ''
                  }
                  onChange={(event) =>
                    setSecrets({ ...secrets, [name]: event.target.value })
                  }
                />
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-slate-400">
            Le query e i file da leggere si scelgono nei Dataset. Usa
            credenziali database con permessi di sola lettura.
          </p>
          {test && (
            <p role="status" className="text-xs text-teal-300">
              Verifica connessione: {test.status}{' '}
              {test.error ||
                (test.result && 'message' in test.result
                  ? test.result.message
                  : '')}
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-error">
              {error}
            </p>
          )}
        </div>
        <footer className="flex items-center justify-end gap-2 px-6 py-4 border-t border-ink-700 bg-ink-900/50 rounded-b-xl">
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="btn-secondary"
          >
            Annulla
          </button>
          {initial && (
            <button
              type="button"
              disabled={busy || testing}
              onClick={() => void verifyConnection()}
              className="btn-secondary"
            >
              Verifica connessione
            </button>
          )}
          <button disabled={busy} className="btn-primary primary-action">
            {busy ? 'Salvataggio…' : 'Salva connettore'}
          </button>
        </footer>
      </form>
    </div>
  );
}

const ports: Record<string, string> = {
  postgresql: '5432',
  postgres: '5432',
  mysql: '3306',
  sqlserver: '1433',
  tsql: '1433',
  oracle: '1521',
  redshift: '5439',
};
function defaultConfiguration(kind: string): Record<string, string> {
  return ports[kind] ? { port: ports[kind] } : {};
}
