import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from './App';

describe('server workspace', () => {
  it('starts empty, clears the legacy mock workspace and enforces the dark theme', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: true, status: 200, json: async () => [] }),
    );
    localStorage.setItem(
      'empiricml_studio_v3',
      JSON.stringify([{ name: 'Old mock' }]),
    );
    localStorage.setItem('empiricml_studio_theme', 'light');
    render(<App />);
    await waitFor(() =>
      expect(screen.queryByText('Caricamento del workspace…')).toBeNull(),
    );
    expect(screen.queryByText('Old mock')).toBeNull();
    expect(localStorage.getItem('empiricml_studio_v3')).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/api/v1/projects', expect.any(Object));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('empiricml_studio_theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Impostazioni' })).toBeTruthy();
  });

  it('shows API errors without replacing them with mock data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Service unavailable')),
    );
    render(<App />);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Service unavailable',
      ),
    );
  });
});

it('protects browser closure during application-owned uploads and releases it after success', async () => {
  const { resourceOperations } = await import('./hooks/resourceOperations');
  let finish!: (response: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, options?: RequestInit) =>
      options?.method === 'POST'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve({ ok: true, status: 200, json: async () => [] }),
    ),
  );
  render(<App />);
  await waitFor(() =>
    expect(screen.queryByText('Caricamento del workspace…')).toBeNull(),
  );
  resourceOperations.upload('guard-test', [new File(['data'], 'file.csv')]);
  expect(
    window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
  ).toBe(false);
  finish({
    ok: true,
    status: 201,
    json: async () => ({ id: 'uploaded', name: 'file.csv' }),
  });
  await waitFor(() => expect(resourceOperations.browserBusy).toBe(false));
  expect(
    window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
  ).toBe(true);
});
