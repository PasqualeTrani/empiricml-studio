import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from './App';

describe('server workspace', () => {
  it('starts empty, clears the legacy mock workspace and preserves the theme', async () => {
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
    localStorage.setItem('empiricml_studio_theme', 'dark');
    render(<App />);
    await waitFor(() =>
      expect(screen.queryByText('Caricamento del workspace…')).toBeNull(),
    );
    expect(screen.queryByText('Old mock')).toBeNull();
    expect(localStorage.getItem('empiricml_studio_v3')).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/api/v1/projects', expect.any(Object));
    fireEvent.click(screen.getByRole('button', { name: /tema/i }));
    expect(localStorage.getItem('empiricml_studio_theme')).toBe('light');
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
