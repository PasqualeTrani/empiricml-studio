import type { Page } from '@playwright/test';

// Native OS dialogs cannot be controlled headlessly. Keep real browser handles,
// IndexedDB, file reads and HTTP transfers; replace only the OS picker boundary.
export async function localPickerFixture(page: Page, content: string) {
  await page.addInitScript(async (csv) => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('PC Research', {
      create: true,
    });
    const nested = await directory.getDirectoryHandle('nested', {
      create: true,
    });
    const file = await nested.getFileHandle('orders.csv', { create: true });
    const writer = await file.createWritable();
    await writer.write(csv);
    await writer.close();
    const target = window as unknown as {
      showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>;
      showOpenFilePicker: (options: {
        startIn: FileSystemDirectoryHandle;
      }) => Promise<FileSystemFileHandle[]>;
      localFilePickerStarts: string[];
    };
    target.localFilePickerStarts = [];
    target.showDirectoryPicker = async () => directory;
    target.showOpenFilePicker = async ({ startIn }) => {
      if (!(await startIn.isSameEntry(directory)))
        throw new Error('File picker did not start in the connector folder');
      target.localFilePickerStarts.push(startIn.name);
      return [file];
    };
  }, content);
}
