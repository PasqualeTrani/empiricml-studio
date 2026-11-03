import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasSlot } from './CanvasNodes';
import { AlgorithmParameter } from './AlgorithmParameter';
import { Parameter } from '../types/empiric';

describe('editor progress markers', () => {
  it('shows the number of configured items in each group', () => {
    const { rerender } = render(
      <CanvasSlot kind="transformer" onAdd={() => undefined} count={0} />,
    );
    expect(screen.getByText('0 configurati')).toBeTruthy();
    rerender(
      <CanvasSlot kind="transformer" onAdd={() => undefined} count={2} />,
    );
    expect(screen.getByText('2 configurati')).toBeTruthy();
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
