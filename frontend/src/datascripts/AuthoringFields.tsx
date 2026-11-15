import { SourceFields, FileFormatFields } from '../etl/SourceFields';
import { PythonCodeEditor } from '../etl/PythonCodeEditor';
import type { Connector } from '../etl/types';
import { fileFormat } from '../files/types';
import { type Authoring, type Mode } from './types';
import { useAuthoring } from './useAuthoring';
import { useProjectFiles } from '../files/useProjectFiles';

export function AuthoringFields({
  projectId,
  value,
  connectors,
  onChange,
  onError,
  onPending,
}: {
  projectId: string;
  value: Authoring;
  connectors: Connector[];
  onChange: (value: Authoring) => void;
  onError: (error: string) => void;
  onPending: (pending: boolean) => void;
}) {
  const files = useProjectFiles(projectId, onError);
  const { configure, editCode } = useAuthoring({
    projectId,
    value,
    onChange,
    onError,
    onPending,
  });
  const compatible = Array.isArray(files)
    ? files.filter((file) => fileFormat(file.name))
    : [];
  const selected = compatible.find((file) => file.id === value.source.fileId);
  const format = selected ? fileFormat(selected.name) : null;
  return (
    <div className="etl-form space-y-4">
      <label>
        Modalità
        <select
          value={value.mode}
          onChange={(event) => void configure(event.target.value as Mode, {})}
        >
          <option value="code">Codice Libero</option>
          <option value="connection">Connessione</option>
          <option value="file">File Locale</option>
        </select>
      </label>
      {value.mode === 'connection' && (
        <SourceFields
          connectors={connectors}
          values={value.source}
          onChange={(source) => void configure('connection', source)}
        />
      )}
      {value.mode === 'file' && (
        <>
          {!compatible.length && (
            <p>Carica un file CSV, Parquet o Excel in Knowledge → Files.</p>
          )}
          <label>
            File del progetto
            <select
              required
              value={String(value.source.fileId || '')}
              onChange={(event) =>
                void configure('file', { fileId: event.target.value })
              }
            >
              <option value="">Scegli file</option>
              {compatible.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.name} · {file.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {format && (
            <FileFormatFields
              fixedFormat
              values={{ ...value.source, format }}
              change={(key, setting) =>
                void configure('file', { ...value.source, [key]: setting })
              }
            />
          )}
        </>
      )}
      <p className="text-sm">
        Definisci main() senza argomenti e restituisci un polars.DataFrame.
      </p>
      <PythonCodeEditor value={value.code} onChange={editCode} />
    </div>
  );
}
