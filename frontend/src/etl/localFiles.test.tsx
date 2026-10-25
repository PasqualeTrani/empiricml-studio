import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SourceFields } from './SourceFields';
import { LocalFolderPicker } from './LocalFolderPicker';
import {
  accessLocalFolder,
  chooseLocalFile,
  chooseLocalFolder,
  readLocalSource,
  refreshProjectDataset,
} from './localFiles';
import { loadFolder, saveFolder } from './localFolderStore';
import type { Connector, ProjectDataset } from './types';
vi.mock('./localFolderStore', () => ({
  loadFolder: vi.fn(),
  saveFolder: vi.fn(),
}));

const connector = {
  id: 'connector',
  projectId: 'project',
  name: 'PC folder',
  description: '',
  configuredSecrets: [],
  kind: 'local',
  configuration: {
    location: 'browser',
    directory: 'Research',
    directoryId: 'folder',
  },
} as Connector;
const file = {
  name: 'data.csv',
  getFile: vi.fn(async () => new File(['x,y\n1,2'], 'data.csv')),
} as unknown as FileSystemFileHandle;
function nativePickers() {
  const folder = {
    name: 'Research',
    queryPermission: vi.fn(async () => 'granted'),
    requestPermission: vi.fn(async () => 'granted'),
    resolve: vi.fn(async () => ['nested', 'data.csv']),
    isSameEntry: vi.fn(async () => true),
    getDirectoryHandle: vi.fn(),
    getFileHandle: vi.fn(async () => file),
  };
  folder.getDirectoryHandle.mockResolvedValue(folder);
  vi.mocked(loadFolder).mockResolvedValue(
    folder as unknown as FileSystemDirectoryHandle,
  );
  vi.stubGlobal(
    'showDirectoryPicker',
    vi.fn(async () => folder),
  );
  vi.stubGlobal(
    'showOpenFilePicker',
    vi.fn(async () => [file]),
  );
  return folder;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('opens the computer folder picker and persists its handle without uploading directory contents', async () => {
  const folder = nativePickers();
  vi.mocked(loadFolder).mockResolvedValueOnce(undefined);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const onChange = vi.fn();
  render(<LocalFolderPicker configuration={{}} onChange={onChange} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Scegli cartella sul PC' }),
  );
  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ location: 'browser', directory: 'Research' }),
    ),
  );
  expect(saveFolder).toHaveBeenCalledWith(expect.any(String), folder);
  expect(fetch).not.toHaveBeenCalled();
});

it('opens the native file picker in the connector folder and returns a relative path', async () => {
  const folder = nativePickers();
  expect(await chooseLocalFile(connector)).toEqual({
    handle: file,
    path: 'nested/data.csv',
    format: 'csv',
    directoryId: 'folder',
  });
  expect(Reflect.get(window, 'showOpenFilePicker')).toHaveBeenCalledWith({
    startIn: folder,
    multiple: false,
  });
});

it('offers file selection instead of a typed local path in the Dataset form', async () => {
  nativePickers();
  const onChange = vi.fn();
  const onFile = vi.fn();
  render(
    <SourceFields
      values={{ connectorId: connector.id }}
      connectors={[connector]}
      onChange={onChange}
      onFile={onFile}
    />,
  );
  expect(
    screen.queryByPlaceholderText(
      'Percorso relativo alla cartella o al prefisso',
    ),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Scegli file dal PC' }));
  await waitFor(() => expect(onFile).toHaveBeenCalledWith(file));
  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ path: 'nested/data.csv' }),
  );
});

it('rejects files outside the selected directory', async () => {
  const folder = nativePickers();
  folder.resolve.mockResolvedValueOnce(null as never);
  await expect(chooseLocalFile(connector)).rejects.toThrow(
    'dentro la cartella',
  );
});

it('requests read permission after reload and never opens a file picker if denied', async () => {
  const folder = nativePickers();
  folder.queryPermission.mockResolvedValue('prompt');
  folder.requestPermission.mockResolvedValue('denied');
  await expect(chooseLocalFile(connector)).rejects.toThrow('Consenti');
  expect(folder.requestPermission).toHaveBeenCalledWith({ mode: 'read' });
  expect(Reflect.get(window, 'showOpenFilePicker')).not.toHaveBeenCalled();
});

it('keeps the existing selection when the native folder picker is cancelled', async () => {
  nativePickers();
  vi.stubGlobal(
    'showDirectoryPicker',
    vi.fn(async () => {
      throw new DOMException('Cancelled', 'AbortError');
    }),
  );
  const onChange = vi.fn();
  render(
    <LocalFolderPicker
      configuration={connector.configuration}
      onChange={onChange}
    />,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Scegli cartella sul PC' }),
  );
  await waitFor(() =>
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('requires reconnecting the named folder in a different browser profile', async () => {
  nativePickers();
  vi.mocked(loadFolder).mockResolvedValueOnce(undefined);
  await accessLocalFolder(connector.configuration);
  expect(saveFolder).toHaveBeenCalledWith(
    'folder',
    expect.objectContaining({ name: 'Research' }),
  );
});

it('refreshes with newly read file bytes and no absolute computer path', async () => {
  const folder = nativePickers();
  const fetch = vi.fn(async () => ({
    ok: true,
    status: 202,
    json: async () => ({ status: 'queued' }),
  }));
  vi.stubGlobal('fetch', fetch);
  const dataset = {
    id: 'dataset',
    source: {
      connectorId: 'connector',
      directoryId: 'folder',
      path: 'nested/data.csv',
      format: 'csv',
    },
  } as unknown as ProjectDataset;
  await refreshProjectDataset(dataset, [connector]);
  expect(folder.getDirectoryHandle).toHaveBeenCalledWith('nested');
  expect(folder.getFileHandle).toHaveBeenCalledWith('data.csv');
  const [url, request] = fetch.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe('/api/v1/project-datasets/dataset/refreshes/local');
  expect((request.body as FormData).get('source')).toBe(
    JSON.stringify(dataset.source),
  );
  expect((request.body as FormData).get('file')).toBeInstanceOf(File);
});

it('requires a new selection when the connector folder changes or the file disappears', async () => {
  const folder = nativePickers();
  await expect(
    readLocalSource(connector, { directoryId: 'other', path: 'data.csv' }),
  ).rejects.toThrow('cambiata');
  folder.getFileHandle.mockRejectedValueOnce(
    new DOMException('Missing', 'NotFoundError'),
  );
  await expect(
    readLocalSource(connector, { directoryId: 'folder', path: 'data.csv' }),
  ).rejects.toThrow('non è disponibile');
});

it('explains unsupported browsers without replacing the PC picker with server paths', async () => {
  vi.stubGlobal('showDirectoryPicker', undefined);
  vi.stubGlobal('showOpenFilePicker', undefined);
  await expect(chooseLocalFolder({})).rejects.toThrow('Chrome o Edge');
  render(<LocalFolderPicker configuration={{}} onChange={vi.fn()} />);
  expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toContain('Chrome o Edge');
});
