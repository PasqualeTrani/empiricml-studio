import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { INITIAL_PROJECTS } from './data/mockData';

const storageKey = 'empiricml_studio_v3';

describe('project navigation and persistence', () => {
  it('searches projects by laboratory dataset and navigates back', () => {
    render(<App />);
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: INITIAL_PROJECTS[0].laboratories[0].datasetName },
    });
    fireEvent.click(screen.getByText(INITIAL_PROJECTS[0].name));
    expect(
      screen.getByRole('heading', { name: INITIAL_PROJECTS[0].name }),
    ).toBeTruthy();
    fireEvent.click(screen.getByText('Tutti i Progetti'));
    expect(
      screen.getByRole('heading', { name: 'Progetti di Machine Learning' }),
    ).toBeTruthy();
  });

  it('requires confirmation before deleting a project and persists the result', () => {
    render(<App />);
    const deleteButtons = screen.getAllByRole('button', {
      name: /Elimina progetto/,
    });
    fireEvent.click(deleteButtons[0]);
    const dialog = screen.getByRole('dialog');
    expect(JSON.parse(localStorage.getItem(storageKey)!).length).toBe(
      INITIAL_PROJECTS.length,
    );
    fireEvent.click(within(dialog).getByText('Annulla'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(deleteButtons[0]);
    fireEvent.click(screen.getByText('Elimina definitivamente'));
    expect(JSON.parse(localStorage.getItem(storageKey)!).length).toBe(
      INITIAL_PROJECTS.length - 1,
    );
  });

  it('restores saved projects and toggles the persistent theme', () => {
    localStorage.setItem(storageKey, JSON.stringify([INITIAL_PROJECTS[0]]));
    localStorage.setItem('empiricml_studio_theme', 'dark');
    render(<App />);
    expect(screen.queryByText(INITIAL_PROJECTS[1].name)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /tema/i }));
    expect(localStorage.getItem('empiricml_studio_theme')).toBe('light');
  });
});
