import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PipelineFields, pipelineIssue } from './PipelineFields';
import type { Pipeline } from '../pipelines/types';

const pipeline = {
  id: 'trained',
  name: 'Classifier',
  latestSuccessfulRunId: 'run',
  inference: { runId: 'run', problem: 'binary', positiveClass: 'yes' },
} as Pipeline;
it('offers successful models and keeps unavailable selections visible for correction', () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <PipelineFields
      values={{ pipelineId: 'missing', predictionColumn: 'prediction' }}
      pipelines={[
        pipeline,
        {
          ...pipeline,
          id: 'untrained',
          name: 'Untrained',
          latestSuccessfulRunId: null,
        },
      ]}
      onChange={onChange}
    />,
  );
  expect(screen.queryByRole('option', { name: 'Untrained' })).toBeNull();
  expect(
    screen.getByRole('option', { name: /Pipeline non disponibile/ }),
  ).toBeTruthy();
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Pipeline'), {
    target: { value: 'trained' },
  });
  expect(onChange).toHaveBeenCalledWith({
    pipelineId: 'trained',
    predictionColumn: 'prediction',
  });
  rerender(
    <PipelineFields
      values={{ pipelineId: 'trained', predictionColumn: 'prediction' }}
      pipelines={[pipeline]}
      onChange={onChange}
    />,
  );
  expect(
    screen.getByText('Probabilità della classe positiva: yes'),
  ).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
it.each(['', '  ', '__studio_row_id__', 'existing'])(
  'rejects invalid prediction column %j',
  (predictionColumn) => {
    expect(
      pipelineIssue({ pipelineId: 'trained', predictionColumn }, [pipeline], {
        inputs: [
          {
            source: 'source',
            port: 'input',
            columns: [{ name: 'existing', type: 'Int64' }],
          },
        ],
        output: null,
        issue: null,
      }),
    ).toBeTruthy();
  },
);
