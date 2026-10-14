import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CanvasViewport } from './CanvasViewport';

it.each(['Adatta alla vista', 'Ripristina vista'])(
  '%s returns a scrolled pipeline to visible content',
  (action) => {
    render(
      <CanvasViewport>
        <div>Pipeline content</div>
      </CanvasViewport>,
    );
    fireEvent.click(screen.getByText('Vista'));
    const viewport = screen.getByLabelText('Canvas esperimento');
    viewport.scrollTop = 500;
    viewport.scrollLeft = 100;
    fireEvent.click(screen.getByRole('button', { name: action }));
    expect(viewport.scrollTop).toBe(0);
    expect(viewport.scrollLeft).toBe(0);
  },
);
