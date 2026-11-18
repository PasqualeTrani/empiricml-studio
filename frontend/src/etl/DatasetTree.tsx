import { useState } from 'react';
import { Folder, File } from 'lucide-react';
import { ResourceTable, megabytes } from '../components/ResourceTable';
import { formatTimestamp } from '../components/formatTimestamp';
import type { DatasetPartition } from './types';

export function DatasetTree({
  files,
  onPreview,
}: {
  files: DatasetPartition[];
  onPreview: (version: string) => void;
}) {
  const [path, setPath] = useState('');
  const groups = new Map<string, DatasetPartition[]>();
  for (const file of files) {
    if (!file.logicalPath.startsWith(path)) continue;
    const name = file.logicalPath.slice(path.length).split('/')[0];
    groups.set(name, [...(groups.get(name) || []), file]);
  }
  const items = [...groups].map(([name, children]) => ({
    id: path + name,
    name,
    children,
    folder: children[0].logicalPath !== path + name,
  }));
  const parts = path.split('/').filter(Boolean);
  return (
    <>
      <nav className="dataset-breadcrumbs" aria-label="Percorso dataset">
        <button onClick={() => setPath('')}>Dataset</button>
        {parts.map((part, index) => (
          <button
            key={index}
            onClick={() => setPath(parts.slice(0, index + 1).join('/') + '/')}
          >
            / {folderLabel(part)}
          </button>
        ))}
        {path && (
          <button
            onClick={() =>
              setPath(
                parts.slice(0, -1).join('/') + (parts.length > 1 ? '/' : ''),
              )
            }
          >
            Livello superiore
          </button>
        )}
      </nav>
      <ResourceTable
        label="Partizioni dataset"
        items={items}
        onOpen={(item) =>
          item.folder
            ? setPath(`${item.id}/`)
            : onPreview(item.children[0].versionId)
        }
        columns={[
          {
            label: 'Nome',
            value: (item) => item.name,
            render: (item) => (
              <span className="flex items-center gap-2">
                {item.folder ? <Folder size={16} /> : <File size={16} />}
                {folderLabel(item.name)}
              </span>
            ),
          },
          {
            label: 'Creazione (UTC)',
            value: (item) => Date.parse(item.children[0].createdAt),
            render: (item) => formatTimestamp(item.children[0].createdAt),
          },
          {
            label: 'Ultimo Aggiornamento (UTC)',
            value: (item) => Date.parse(item.children.at(-1)!.updatedAt),
            render: (item) => formatTimestamp(item.children.at(-1)!.updatedAt),
          },
          {
            label: 'Dimensione (MB)',
            value: (item) =>
              item.children.reduce((sum, file) => sum + file.sizeBytes, 0),
            render: (item) =>
              megabytes(
                item.children.reduce((sum, file) => sum + file.sizeBytes, 0),
              ),
          },
        ]}
        actions={(item) =>
          item.folder
            ? [{ label: 'Apri', run: () => setPath(`${item.id}/`) }]
            : [
                {
                  label: 'Anteprima dati',
                  run: () => onPreview(item.children[0].versionId),
                },
              ]
        }
      />
    </>
  );
}

function folderLabel(name: string) {
  return name === 'previous' ? 'Storico precedente' : name;
}
