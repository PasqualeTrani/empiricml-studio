// Directory handles stay on this browser; the backend only receives display metadata.
export async function folderStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('studio-local-folders', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('folders');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadFolder(id: string) {
  const db = await folderStore();
  try {
    return await new Promise<FileSystemDirectoryHandle | undefined>(
      (resolve, reject) => {
        const request = db
          .transaction('folders')
          .objectStore('folders')
          .get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
  } finally {
    db.close();
  }
}

export async function saveFolder(
  id: string,
  handle: FileSystemDirectoryHandle,
) {
  const db = await folderStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('folders', 'readwrite');
      transaction.objectStore('folders').put(handle, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
