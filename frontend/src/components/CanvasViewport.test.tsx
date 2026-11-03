import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { openEditor } from './canvasTestUtils';
afterEach(() => vi.unstubAllGlobals());
it('provides a dedicated React Flow viewport with navigation controls', async () => {
  await openEditor();
  const canvas = screen.getByLabelText('Canvas esperimento');
  expect(canvas.querySelector('.react-flow')).toBeTruthy();
  expect(canvas.querySelector('.react-flow__background')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Zoom In' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Zoom Out' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Fit View' })).toBeTruthy();
});
