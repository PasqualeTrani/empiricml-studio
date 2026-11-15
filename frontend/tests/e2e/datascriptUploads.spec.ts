import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { expect, test } from '@playwright/test';

function uploadAdmission(baseURL: string, path: string) {
  return new Promise<number>((resolve, reject) => {
    const url = new URL(path, baseURL);
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, {
      method: 'POST',
      headers: {
        ...(process.env.E2E_GITHUB_TOKEN
          ? { 'X-Github-Token': process.env.E2E_GITHUB_TOKEN }
          : {}),
        Expect: '100-continue',
        'Content-Length': 300 * 1024 * 1024,
        'Content-Type': 'multipart/form-data; boundary=fixture',
      },
    });
    // Check admission without transferring hundreds of MiB or creating a job.
    request.once('continue', () => {
      resolve(100);
      request.destroy();
    });
    request.once('response', (response) => {
      resolve(response.statusCode!);
      response.destroy();
      request.destroy();
    });
    request.on('error', reject);
    request.setTimeout(5000, () =>
      request.destroy(new Error('Upload admission timed out')),
    );
    request.flushHeaders();
  });
}

test('Files uploads retain the per-file limit and local run uploads are removed', async ({
  baseURL,
  request,
}) => {
  const identifier = '00000000000000000000000000000000';
  expect(
    await uploadAdmission(
      baseURL!,
      `/api/v1/datascripts/${identifier}/runs/local`,
    ),
  ).toBe(413);
  expect(await uploadAdmission(baseURL!, '/api/v1/projects')).toBe(413);
  const response = await request.post(
    `/api/v1/datascripts/${identifier}/runs/local`,
    {
      multipart: {
        revision: '1',
        files: {
          name: 'sample.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('x\n1\n'),
        },
      },
    },
  );
  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ detail: 'Not Found' });
});
