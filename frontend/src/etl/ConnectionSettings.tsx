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

export function ConnectionSettings({
  kind,
  configuration,
  setConfiguration,
  entry,
}: {
  kind: string;
  configuration: Record<string, string>;
  setConfiguration: (value: Record<string, string>) => void;
  entry?: ConnectorCatalog;
}) {
  const fields = entry?.fields.filter(
    (name) =>
      kind !== 'sql' ||
      !['database', 'service'].includes(name) ||
      name === (configuration.dialect === 'oracle' ? 'service' : 'database'),
  );
  return (
    <>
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
    </>
  );
}
export function ConnectionSecrets({
  initial,
  entry,
  secrets,
  setSecrets,
}: {
  initial?: Connector;
  entry?: ConnectorCatalog;
  secrets: Record<string, string>;
  setSecrets: (value: Record<string, string>) => void;
}) {
  return (
    <>
      {entry?.secrets.map((name) => (
        <label key={name} className="block text-sm font-medium text-slate-300">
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
    </>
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
export function defaultConfiguration(kind: string): Record<string, string> {
  return ports[kind] ? { port: ports[kind] } : {};
}
