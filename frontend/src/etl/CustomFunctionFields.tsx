import { PythonCodeEditor } from './PythonCodeEditor';
import type { CustomInput } from './customFunction';
import { useCodeFormatting, useCodeValidation } from './useCustomCode';

export function CustomFunctionFields({
  values,
  labels,
  onChange,
  onValidated,
}: {
  values: Record<string, unknown>;
  labels: Record<string, string>;
  onChange: (values: Record<string, unknown>) => void;
  onValidated: (code: string | null) => void;
}) {
  const code = String(values.code || '');
  const inputs = (values.inputs || []) as CustomInput[];
  const signature = JSON.stringify({ code, inputs });
  const update = (next: string) => onChange({ ...values, code: next });
  const validationError = useCodeValidation(signature, onValidated);
  const formatting = useCodeFormatting(signature, update);
  const error = validationError || formatting.error;
  return (
    <>
      <dl>
        {inputs.map((input) => (
          <div key={input.edgeId}>
            <dt>{labels[input.edgeId] || input.argument}</dt>
            <dd>
              <code>{input.argument}</code>
            </dd>
          </div>
        ))}
      </dl>
      <p>
        Polars è disponibile come <code>pl</code>. Restituisci un unico{' '}
        <code>pl.LazyFrame</code>.
      </p>
      <PythonCodeEditor value={code} onChange={update} />
      <button
        type="button"
        disabled={formatting.formatting}
        onClick={() => void formatting.format()}
      >
        Formatta codice
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
