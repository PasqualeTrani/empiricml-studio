import { api, post } from '../api';
import { loadFolder, saveFolder } from './localFolderStore';
import type { Connector, EtlJob, ProjectDataset } from './types';

type ReadableDirectory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
};
type PickerWindow = Window & {
  showDirectoryPicker?: (options: {
    mode: 'read';
    startIn?: FileSystemDirectoryHandle;
  }) => Promise<ReadableDirectory>;
  showOpenFilePicker?: (options: {
    startIn: FileSystemDirectoryHandle;
    multiple: false;
  }) => Promise<FileSystemFileHandle[]>;
};
const picker = window as PickerWindow;
export const supportsLocalFolders = () =>
  !!picker.showDirectoryPicker && !!picker.showOpenFilePicker;
export const isBrowserConnector = (connector?: Connector) =>
  connector?.kind === 'local' && connector.configuration.location === 'browser';
export const cancelledPicker = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';

function requirePickers() {
  if (!supportsLocalFolders())
    throw new Error(
      'Per scegliere cartelle dal PC apri questa pagina HTTPS in Chrome o Edge.',
    );
}

export async function chooseLocalFolder(configuration: Record<string, string>) {
  requirePickers();
  const previous = configuration.directoryId
    ? await loadFolder(configuration.directoryId)
    : undefined;
  const handle = await picker.showDirectoryPicker!({
    mode: 'read',
    ...(previous ? { startIn: previous } : {}),
  });
  const same = previous && (await handle.isSameEntry(previous));
  const directoryId = same ? configuration.directoryId : crypto.randomUUID();
  await saveFolder(directoryId, handle);
  return { location: 'browser', directory: handle.name, directoryId };
}

export async function accessLocalFolder(configuration: Record<string, string>) {
  requirePickers();
  let handle = (await loadFolder(configuration.directoryId)) as
    | ReadableDirectory
    | undefined;
  if (!handle) {
    // Handles cannot be shared across computers or browser profiles.
    handle = await picker.showDirectoryPicker!({ mode: 'read' });
    if (handle.name !== configuration.directory)
      throw new Error(
        `Seleziona la cartella «${configuration.directory}» del connettore.`,
      );
    await saveFolder(configuration.directoryId, handle);
  }
  if (
    (await handle.queryPermission({ mode: 'read' })) !== 'granted' &&
    (await handle.requestPermission({ mode: 'read' })) !== 'granted'
  ) {
    throw new Error(
      'Consenti l’accesso in lettura alla cartella per continuare.',
    );
  }
  return handle;
}

export async function chooseLocalFile(connector: Connector) {
  const directory = await accessLocalFolder(connector.configuration);
  const [handle] = await picker.showOpenFilePicker!({
    startIn: directory,
    multiple: false,
  });
  const parts = await directory.resolve(handle);
  if (!parts?.length)
    throw new Error('Seleziona un file dentro la cartella del connettore.');
  const extension = handle.name.split('.').pop()?.toLowerCase();
  const format =
    extension === 'parquet'
      ? 'parquet'
      : ['xlsx', 'xls', 'xlsb'].includes(extension || '')
        ? 'excel'
        : extension === 'csv'
          ? 'csv'
          : null;
  if (!format) throw new Error('Seleziona un file CSV, Parquet o Excel.');
  return {
    handle,
    path: parts.join('/'),
    format,
    directoryId: connector.configuration.directoryId,
  };
}

export async function readLocalSource(
  connector: Connector,
  source: Record<string, unknown>,
) {
  if (source.directoryId !== connector.configuration.directoryId)
    throw new Error(
      'La cartella del connettore è cambiata: modifica il Dataset e seleziona nuovamente il file.',
    );
  let directory: FileSystemDirectoryHandle = await accessLocalFolder(
    connector.configuration,
  );
  const parts = String(source.path).split('/');
  if (parts.some((part) => !part || ['.', '..'].includes(part)))
    throw new Error('Percorso del file non valido.');
  try {
    for (const part of parts.slice(0, -1))
      directory = await directory.getDirectoryHandle(part);
    return await (await directory.getFileHandle(parts.at(-1)!)).getFile();
  } catch {
    throw new Error(
      'Il file non è disponibile nella cartella del connettore. Ripristinalo oppure selezionalo nuovamente modificando il Dataset.',
    );
  }
}

export function sendLocalFile<T>(
  path: string,
  key: string,
  value: unknown,
  file: File,
) {
  if (file.size > 256 * 1024 * 1024)
    throw new Error('Il file supera il limite di 256 MiB.');
  const body = new FormData();
  body.set(key, JSON.stringify(value));
  body.set('file', file);
  return api<T>(path, { method: 'POST', body });
}

export async function refreshProjectDataset(
  dataset: ProjectDataset,
  connectors: Connector[],
) {
  const connector = connectors.find((c) => c.id === dataset.source.connectorId);
  if (connector && isBrowserConnector(connector)) {
    const file = await readLocalSource(connector, dataset.source);
    return sendLocalFile<EtlJob>(
      `/project-datasets/${dataset.id}/refreshes/local`,
      'source',
      dataset.source,
      file,
    );
  }
  return post<EtlJob>(`/project-datasets/${dataset.id}/refreshes`, {});
}
