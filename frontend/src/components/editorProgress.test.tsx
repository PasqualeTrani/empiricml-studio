import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlgorithmParameter } from './AlgorithmParameter';
import { Parameter } from '../types/empiric';

describe('editor progress markers', () => {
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
