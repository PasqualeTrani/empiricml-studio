import { useRef, useState } from 'react';
import { api, post } from '../api';
import { useModalFocus } from '../hooks/useModalFocus';
import { SourceUpload } from './SourceUpload';
import type { Connector, ConnectorCatalog, SourceFile } from './types';

const labels: Record<string, string> = {
  uri: 'URI di connessione (cifrato)',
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
  sessionToken: 'Token di sessione',
};
export function ConnectorForm({
  projectId,
  catalog,
  initial,
  files,
  onFiles,
  onSaved,
  onClose,
}: {
  projectId: string;
  catalog: ConnectorCatalog[];
  initial?: Connector;
  files: SourceFile[];
  onFiles: (file: SourceFile) => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState(initial?.kind || 'local');
  const [configuration, setConfiguration] = useState(
    initial?.configuration || {},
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
                  setConfiguration({});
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
            {entry?.fields.map((name) => (
              <label key={name}>
                {labels[name] || name}
                {name === 'path' ? (
                  <select
                    value={configuration[name] || ''}
                    onChange={(event) =>
                      setConfiguration({
                        ...configuration,
                        [name]: event.target.value,
                      })
                    }
                  >
                    <option value="">Scegli un file SQLite</option>
                    {files
                      .filter((file) => /\.(sqlite|db)$/.test(file.path))
                      .map((file) => (
                        <option key={file.id} value={file.path}>
                          {file.name}
                        </option>
                      ))}
                  </select>
                ) : name === 'dialect' ? (
                  <select
                    value={configuration[name] || ''}
                    onChange={(event) =>
                      setConfiguration({
                        ...configuration,
                        [name]: event.target.value,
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
            ))}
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
            {['local', 'sqlite'].includes(kind) && (
              <SourceUpload projectId={projectId} onUploaded={onFiles} />
            )}
          </fieldset>
          <p>
            Le query e i file da leggere si scelgono nei nodi Extract. Usa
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
