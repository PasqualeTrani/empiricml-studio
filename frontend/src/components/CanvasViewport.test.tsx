import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CanvasViewport } from './CanvasViewport';

it('keeps normal scrolling and does not intercept pointer gestures or expose view controls', () => {
  render(
    <CanvasViewport>
      <button>Pipeline content</button>
    </CanvasViewport>,
  );
  const viewport = screen.getByLabelText('Canvas esperimento');
  viewport.scrollTop = 500;
  fireEvent.pointerDown(viewport, { button: 0, clientX: 20, clientY: 20 });
  fireEvent.pointerMove(viewport, { clientX: 80, clientY: 100 });
  fireEvent.pointerUp(viewport);
  expect(viewport.scrollTop).toBe(500);
  expect(
    screen.getByText('Pipeline content').parentElement?.style.transform,
  ).toBe('');
  expect(screen.queryByText('Vista')).toBeNull();
  expect(screen.queryByRole('button', { name: /zoom|Adatta/ })).toBeNull();
});
