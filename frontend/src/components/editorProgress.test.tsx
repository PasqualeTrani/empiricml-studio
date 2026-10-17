import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasSlot } from './CanvasNodes';
import { AlgorithmParameter } from './AlgorithmParameter';
import { Parameter } from '../types/empiric';

describe('editor progress markers', () => {
  it('shows the completion check only when the section is configured', () => {
    const { rerender } = render(
      <CanvasSlot kind="transformer" onAdd={() => undefined} count={0} />,
    );
    expect(document.querySelector('.section-complete')).toBeNull();
    rerender(
      <CanvasSlot kind="transformer" onAdd={() => undefined} count={2} />,
    );
    expect(document.querySelector('.section-complete')).toBeTruthy();
  });

  it('renders locked parameters as read-only with a lock indicator', () => {
    const parameter = {
      name: 'n_jobs',
      type: 'int',
      default: 1,
      editable: false,
      reason: 'Controlled by the application',
    } as unknown as Parameter;
    render(
      <AlgorithmParameter
        parameter={parameter}
        fixed={{}}
        onChange={() => undefined}
      />,
    );
    const input = screen.getByLabelText('n_jobs') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.title).toBe('Controlled by the application');
    expect(document.querySelector('.locked-parameter')).toBeTruthy();
  });
});
