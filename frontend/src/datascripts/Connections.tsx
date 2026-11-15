import { useProjectFiles } from '../files/useProjectFiles';
import type { Connector } from '../etl/types';
import { fileFormat } from '../files/types';
import type { Datascript } from './types';

export function Connections({
  value,
  connectors,
  onChange,
  onError,
}: {
  value: Datascript;
  connectors: Connector[];
  onChange: (value: Datascript) => void;
  onError: (error: string) => void;
}) {
  const files = useProjectFiles(value.projectId, onError);
  return (
    <details className="etl-form card p-4">
      <summary>Risorse associate</summary>
      <p>
        Usa gli alias con read_sql(alias, query), read_file(alias, path) e
        read_project_file(alias).
      </p>
      <ResourceAssociations
        kind="connections"
        value={value}
        options={connectors}
        onChange={onChange}
      />
      <ResourceAssociations
        kind="files"
        value={value}
        options={
          Array.isArray(files)
            ? files.filter((file) => fileFormat(file.name))
            : []
        }
        onChange={onChange}
      />
    </details>
  );
}

function ResourceAssociations({
  kind,
  value,
  options,
  onChange,
}: {
  kind: 'connections' | 'files';
  value: Datascript;
  options: { id: string; name: string }[];
  onChange: (value: Datascript) => void;
}) {
  const entries = Object.entries(value[kind]);
  const replace = (entries: [string, string][]) =>
    onChange({ ...value, [kind]: Object.fromEntries(entries) });
  function rename(index: number, name: string) {
    if (entries.some(([key], i) => key === name && i !== index)) return;
    replace(entries.map(([key, id], i) => [i === index ? name : key, id]));
  }
  function add() {
    let index = 1;
    while (`resource${index}` in value[kind]) index++;
    replace([...entries, [`resource${index}`, options[0].id]]);
  }
  return (
    <div className="space-y-2 mt-3">
      {entries.map(([alias, id], index) => (
        <fieldset
          key={index}
          disabled={alias === 'source' && value.mode !== 'code'}
          className="flex gap-2"
        >
          <label>
            Alias
            <input
              value={alias}
              onChange={(event) => rename(index, event.target.value)}
            />
          </label>
          <label>
            {kind === 'files' ? 'File' : 'Connessione'}
            <select
              value={id}
              onChange={(event) =>
                onChange({
                  ...value,
                  [kind]: { ...value[kind], [alias]: event.target.value },
                })
              }
            >
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => replace(entries.filter(([key]) => key !== alias))}
          >
            Rimuovi alias
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn-secondary"
        disabled={!options.length}
        onClick={add}
      >
        {kind === 'files' ? 'Associa file' : 'Associa connessione'}
      </button>
    </div>
  );
}
