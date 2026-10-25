import { useRef, useState } from 'react';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import { LocalFolderPicker } from './LocalFolderPicker';
import { SourceBrowser } from './SourceBrowser';
import type { Connector, ConnectorCatalog } from './types';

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
}: {
  projectId: string;
  catalog: ConnectorCatalog[];
  initial?: Connector;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState(initial?.kind || 'local');
  const [configuration, setConfiguration] = useState(
    initial?.configuration || defaultConfiguration('local'),
  );
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const focus = useRef<HTMLInputElement>(null);
  const close = () => {
    if (!busy) onClose();
  };
  useModalFocus(true, close, focus);
  const entry = catalog.find((item) => item.kind === kind);
  const fields = entry?.fields.filter(
    (name) =>
      kind !== 'sql' ||
      !['database', 'service'].includes(name) ||
      name === (configuration.dialect === 'oracle' ? 'service' : 'database'),
  );
  return (
    <div
      className="editor-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Configura connettore"
    >
      <form
        className="editor-panel canvas-dialog etl-form"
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
        <header>
          <h2>{initial ? 'Modifica connettore' : 'Nuovo connettore'}</h2>
          <button type="button" onClick={close} disabled={busy}>
            Annulla
          </button>
        </header>
        <div className="canvas-dialog-body">
          <fieldset disabled={busy}>
            <label>
              Nome
              <input
                ref={focus}
                name="name"
                minLength={3}
                required
                defaultValue={initial?.name}
              />
            </label>
            <label>
              Descrizione
              <textarea
                name="description"
                defaultValue={initial?.description}
              />
            </label>
            <label>
              Tipo connettore
              <select
                value={kind}
                disabled={!!initial}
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
                <label key={name}>
                  {labels[name] || name}
                  {name === 'dialect' ? (
                    <select
                      value={configuration[name] || ''}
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
              <label key={name}>
                {labels[name] || name}
                {initial?.configuredSecrets.includes(name) && ' · configurato'}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={secrets[name] || ''}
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
          <p>
            Le query e i file da leggere si scelgono nei Dataset. Usa
            credenziali database con permessi di sola lettura.
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <button disabled={busy} className="primary-action">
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
