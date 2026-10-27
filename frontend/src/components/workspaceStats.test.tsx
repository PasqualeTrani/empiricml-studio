import { render, screen } from '@testing-library/react';
import { FlaskConical } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Project } from '../types/empiric';
import { EmptyState } from './EmptyState';
import { WorkspaceStats } from './WorkspaceStats';

describe('EmptyState', () => {
  it('renders icon, title, description and actions', () => {
    const onClick = vi.fn();
    render(
      <EmptyState
        icon={FlaskConical}
        title="Nessun progetto registrato"
        description="Inizia creando il tuo primo progetto."
        action={{ label: '+ Crea il primo Progetto', onClick }}
        secondaryAction={{ label: 'Azzera ricerca', onClick }}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Nessun progetto registrato',
    );
    expect(
      screen.getByRole('button', { name: '+ Crea il primo Progetto' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Azzera ricerca' })).toBeTruthy();
  });

  it('renders without actions', () => {
    render(
      <EmptyState
        icon={FlaskConical}
        title="Titolo"
        description="Descrizione"
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Titolo');
    expect(document.querySelectorAll('button').length).toBe(0);
  });
});

describe('WorkspaceStats', () => {
  const project = (over: Partial<Project>): Project =>
    ({
      id: 'p',
      name: 'P',
      description: '',
      createdAt: '',
      updatedAt: '',
      laboratories: [],
      ...over,
    }) as Project;

  it('shows workspace totals including active experiments', () => {
    const projects = [
      project({
        laboratories: [
          {
            id: 'l1',
            experiments: [{ status: 'completed' }, { status: 'running' }],
          } as unknown as Project['laboratories'][number],
        ],
      }),
      project({
        laboratories: [
          {
            id: 'l2',
            experiments: [],
          } as unknown as Project['laboratories'][number],
          {
            id: 'l3',
            experiments: [],
          } as unknown as Project['laboratories'][number],
        ],
      }),
    ];
    render(<WorkspaceStats projects={projects} />);
    const strip = screen.getByText('Progetti').closest('.stats-strip')!;
    expect(strip.textContent).toContain('Laboratori');
    expect(strip.textContent).toContain('Esperimenti');
    expect(strip.textContent).toContain('In esecuzione');
    const values = Array.from(strip.querySelectorAll('.font-bold')).map(
      (el) => el.textContent,
    );
    expect(values).toEqual(['2', '3', '2', '1']);
  });

  it('renders nothing for an empty workspace', () => {
    const { container } = render(<WorkspaceStats projects={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
