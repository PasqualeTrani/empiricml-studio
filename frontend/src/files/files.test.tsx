import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FileCollection } from './Collection';

afterEach(() => vi.unstubAllGlobals());
it('uploads one file per request and keeps successes when another upload fails', async () => {
  const uploads: File[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== 'POST')
        return { ok: true, status: 200, json: async () => [] };
      const file = (options.body as FormData).get('file') as File;
      uploads.push(file);
      return file.name === 'broken'
        ? {
            ok: false,
            status: 413,
            json: async () => ({ detail: 'Too large' }),
          }
        : {
            ok: true,
            status: 201,
            json: async () => ({
              id: String(uploads.length),
              name: file.name,
              size: file.size,
              createdAt: '2026-11-15T12:00:00Z',
            }),
          };
    }),
  );
  const actions = document.createElement('div');
  document.body.append(actions);
  render(<FileCollection projectId="project" actions={actions} />);
  expect(actions.querySelector('button')?.className).toBe('btn-secondary');
  expect(actions.querySelector('svg')?.getAttribute('width')).toBe('16');
  await screen.findByText(/Nessun file/);
  fireEvent.change(screen.getByLabelText('Carica file'), {
    target: {
      files: [
        new File(['one'], 'same'),
        new File(['bad'], 'broken'),
        new File(['two'], 'same'),
      ],
    },
  });
  await waitFor(() =>
    expect(screen.getAllByRole('link', { name: 'Download' })).toHaveLength(2),
  );
  expect(uploads.map((file) => file.name)).toEqual(['same', 'broken', 'same']);
  expect(screen.getByRole('alert').textContent).toContain('broken');
  actions.remove();
});
