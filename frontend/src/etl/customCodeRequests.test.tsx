import { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CustomFunctionFields } from './CustomFunctionFields';
import { useCodeFormatting } from './useCustomCode';

vi.mock('./PythonCodeEditor', () => ({
  PythonCodeEditor: ({
    value,
    onChange,
  }: {
    value: string;
    onChange: (value: string) => void;
  }) => (
    <textarea
      aria-label="Code"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
afterEach(() => vi.unstubAllGlobals());
function Fields() {
  const [values, setValues] = useState<Record<string, unknown>>({
    code: 'def f(a): return a',
    inputs: [{ edgeId: 'edge', argument: 'a' }],
  });
  return (
    <CustomFunctionFields
      values={values}
      onChange={setValues}
      labels={{ edge: 'Source' }}
      onValidated={() => {}}
    />
  );
}
it('does not apply an obsolete format response after the user edits again', async () => {
  let formatted!: (value: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.endsWith('/format')
        ? new Promise<Response>((resolve) => {
            formatted = resolve;
          })
        : Promise.resolve(
            new Response(
              JSON.stringify({ code: 'def f(a): return a', error: null }),
            ),
          ),
    ),
  );
  render(<Fields />);
  fireEvent.click(screen.getByText('Formatta codice'));
  fireEvent.change(screen.getByLabelText('Code'), {
    target: { value: 'def changed(a): return a' },
  });
  await act(async () => {
    formatted(
      new Response(
        JSON.stringify({ code: 'def old(a):\n    return a\n', error: null }),
      ),
    );
  });
  await waitFor(() =>
    expect(screen.getByText('Formatta codice').hasAttribute('disabled')).toBe(
      false,
    ),
  );
  expect((screen.getByLabelText('Code') as HTMLTextAreaElement).value).toBe(
    'def changed(a): return a',
  );
});

it('clears formatting errors when their code is replaced', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: { message: 'Invalid syntax', line: 2, column: 3 },
          }),
        ),
    ),
  );
  const { result, rerender } = renderHook(
    ({ signature }) => useCodeFormatting(signature, () => {}),
    { initialProps: { signature: 'old code' } },
  );
  await act(() => result.current.format());
  expect(result.current.error).toContain('Invalid syntax');
  rerender({ signature: 'corrected code' });
  expect(result.current.error).toBe('');
});
