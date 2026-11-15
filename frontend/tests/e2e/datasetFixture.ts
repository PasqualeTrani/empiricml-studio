import { sourceDataset } from './datascriptFixture';
import type { Page } from '@playwright/test';

export async function projectDataset(
  page: Page,
  projectId: string,
  name: string,
  content: string,
) {
  const dataset = await sourceDataset(
    page.request,
    projectId,
    name,
    { path: name.endsWith('.csv') ? name : `${name}.csv` },
    Buffer.from(content),
  );
  return dataset.currentVersion;
}
