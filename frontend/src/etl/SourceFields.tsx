import { LocalFilePicker } from './LocalFilePicker';
import { isBrowserConnector } from './localFiles';
import type { Connector } from './types';

export function SourceFields({
  values,
  connectors,
  onChange,
  onFile,
}: {
  onFile: (file: FileSystemFileHandle | null) => void;
  values: Record<string, unknown>;
  connectors: Connector[];
  onChange: (values: Record<string, unknown>) => void;
}) {
  const selected = connectors.find(
    (connector) => connector.id === values.connectorId,
  );
  const file = selected && ['local', 's3'].includes(selected.kind);
  const change = (key: string, value: unknown) =>
    onChange({ ...values, [key]: value });
  return (
    <>
      <label>
        Connettore
        <select
          required
          value={String(values.connectorId || '')}
          onChange={(event) => {
            onFile(null);
            onChange({
              connectorId: event.target.value,
              ...(['local', 's3'].includes(
                connectors.find((c) => c.id === event.target.value)?.kind || '',
              )
                ? { format: 'csv' }
                : {}),
            });
          }}
        >
          <option value="">Scegli connettore</option>
          {connectors.map((connector) => (
            <option key={connector.id} value={connector.id}>
              {connector.name} · {connector.kind}
            </option>
          ))}
        </select>
      </label>
      {selected &&
        (file ? (
          <>
            {isBrowserConnector(selected) ? (
              <LocalFilePicker
                connector={selected}
                values={values}
                onChange={onChange}
                onFile={onFile}
              />
            ) : (
              <label>
                File da leggere
                <input
                  required
                  placeholder="Percorso relativo alla cartella o al prefisso"
                  value={String(values.path || '')}
                  onChange={(event) => change('path', event.target.value)}
                />
              </label>
            )}
            <label>
              Formato
              <select
                value={String(values.format || 'csv')}
                onChange={(event) => change('format', event.target.value)}
              >
                <option value="csv">CSV</option>
                <option value="parquet">Parquet</option>
                <option value="excel">Excel</option>
              </select>
            </label>
            {values.format !== 'parquet' && (
              <>
                {values.format !== 'excel' && (
                  <label>
                    Separatore
                    <input
                      maxLength={1}
                      value={String(values.separator ?? ',')}
                      onChange={(event) =>
                        change('separator', event.target.value)
                      }
                    />
                  </label>
                )}
                <label>
                  Righe iniziali da saltare
                  <input
                    type="number"
                    min={0}
                    value={Number(values.skipRows || 0)}
                    onChange={(event) =>
                      change('skipRows', Number(event.target.value))
                    }
                  />
                </label>
              </>
            )}
            {values.format === 'excel' && (
              <label>
                Foglio Excel
                <input
                  value={String(values.sheet || '')}
                  onChange={(event) =>
                    change('sheet', event.target.value || null)
                  }
                />
              </label>
            )}
            {values.format !== 'parquet' && (
              <label>
                <input
                  type="checkbox"
                  checked={values.header !== false}
                  onChange={(event) => change('header', event.target.checked)}
                />{' '}
                Prima riga di intestazione
              </label>
            )}
          </>
        ) : (
          <label>
            Query SQL di sola lettura
            <textarea
              required
              rows={7}
              value={String(values.query || '')}
              placeholder="SELECT …"
              onChange={(event) => change('query', event.target.value)}
            />
          </label>
        ))}
    </>
  );
}
