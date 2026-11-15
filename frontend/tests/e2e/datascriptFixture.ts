import { expect, test, type APIRequestContext } from '@playwright/test';

export async function environmentReady(
  request: APIRequestContext,
  projectId: string,
) {
  test.setTimeout(Math.max(test.info().timeout, 600000));
  await expect
    .poll(
      async () => {
        const state = await (
          await request.get(`/api/v1/projects/${projectId}/python-environment`)
        ).json();
        if (state.operation.status === 'failed')
          throw new Error(state.operation.error);
        return !!state.activeVersion;
      },
      { timeout: 300000 },
    )
    .toBe(true);
}

export async function sourceDataset(
  request: APIRequestContext,
  projectId: string,
  name: string,
  source: Record<string, unknown>,
  content?: Buffer,
) {
  await environmentReady(request, projectId);
  if (content) {
    const upload = await request.post(
      `/api/v1/projects/${projectId}/files/upload`,
      {
        multipart: {
          file: {
            name: String(source.path || 'source.csv'),
            mimeType: 'application/octet-stream',
            buffer: content,
          },
        },
      },
    );
    expect(upload.status()).toBe(201);
    source = { mode: 'file', source: { fileId: (await upload.json()).id } };
  }
  const template = await request.post(
    `/api/v1/projects/${projectId}/datascript-template`,
    { data: source },
  );
  expect(template.status()).toBe(200);
  const created = await request.post(
    `/api/v1/projects/${projectId}/datascripts`,
    { data: { name, ...(await template.json()) } },
  );
  expect(created.status()).toBe(201);
  const script = await created.json();
  const response = await request.post(`/api/v1/datascripts/${script.id}/runs`, {
    data: { revision: script.revision },
  });
  expect(response.status()).toBe(202);
  const run = await response.json();
  await expect
    .poll(
      async () => {
        const current = await (
          await request.get(`/api/v1/datascript-runs/${run.id}`)
        ).json();
        if (['failed', 'interrupted'].includes(current.status))
          throw new Error(current.error);
        return current.status;
      },
      { timeout: 120000 },
    )
    .toBe('completed');
  const current = await (
    await request.get(`/api/v1/datascripts/${script.id}`)
  ).json();
  return (
    await request.get(`/api/v1/project-datasets/${current.outputDatasetId}`)
  ).json();
}
