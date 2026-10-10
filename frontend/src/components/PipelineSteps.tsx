import { Catalog, PipelineStep, Preview, Transformer } from '../types/empiric';
import { ParameterEditor } from './EditorControls';
export function PipelineSteps({
  catalog,
  steps,
  available,
  generated,
  schemaStatus,
  target,
  preview,
  onChange,
}: {
  catalog: Catalog | null;
  steps: PipelineStep[];
  available: (index: number) => string[];
  generated: (index: number) => string[];
  schemaStatus: (index: number) => string | undefined;
  target: string;
  preview: Preview | null;
  onChange: (steps: PipelineStep[]) => void;
}) {
  const change = (value: { steps: PipelineStep[] }) => onChange(value.steps);
  const updateStep = (index: number, step: PipelineStep) =>
    onChange(steps.map((s, i) => (i === index ? step : s)));
  const move = (index: number, offset: number) => {
    const updated = [...steps];
    [updated[index], updated[index + offset]] = [
      updated[index + offset],
      updated[index],
    ];
    onChange(updated);
  };
  return (
    <section aria-labelledby="pipeline-transformers-heading">
      <h3 id="pipeline-transformers-heading">Trasformazioni ordinate</h3>
      <label>
        Aggiungi trasformatore
        <select
          aria-label="Aggiungi trasformatore"
          value=""
          onChange={(e) => {
            const transformer = catalog?.transformers.find(
              (t) => t.name === e.target.value,
            );
            if (!transformer) return;
            const parameters = initialParameters(transformer);
            change({
              steps: [
                ...steps,
                {
                  id: crypto.randomUUID(),
                  transformer: transformer.name,
                  parameters,
                },
              ],
            });
          }}
        >
          <option value="">Scegli trasformatore</option>
          {catalog?.transformers.map((t) => (
            <option key={t.name}>{t.name}</option>
          ))}
        </select>
      </label>
      {steps.map((step, index) => (
        <fieldset key={step.id}>
          <legend>
            {index + 1}. {step.transformer}
          </legend>
          <details open>
            <summary>
              Configura passaggio
              {Array.isArray(step.parameters.features) &&
                ` · ${step.parameters.features.length} feature`}
            </summary>
            <button
              type="button"
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              Sposta su
            </button>
            <button
              type="button"
              disabled={index === steps.length - 1}
              onClick={() => move(index, 1)}
            >
              Sposta giù
            </button>
            <button
              type="button"
              onClick={() =>
                change({ steps: steps.filter((_, i) => i !== index) })
              }
            >
              Rimuovi passaggio
            </button>
            {catalog?.transformers
              .find((t) => t.name === step.transformer)
              ?.parameters.map((parameter) => (
                <ParameterEditor
                  key={parameter.name}
                  parameter={parameter}
                  columns={available(index)}
                  generated={generated(index)}
                  status={schemaStatus(index)}
                  target={target}
                  value={step.parameters[parameter.name]}
                  onChange={(value) => {
                    const parameters = { ...step.parameters };
                    if (value === undefined) delete parameters[parameter.name];
                    else parameters[parameter.name] = value;
                    updateStep(index, { ...step, parameters });
                  }}
                />
              ))}
            <StepSchema step={preview?.steps[index]} />
          </details>
        </fieldset>
      ))}
    </section>
  );
}

function initialParameters(transformer: Transformer): Record<string, unknown> {
  return Object.fromEntries(
    transformer.parameters
      .filter((p) => ['features', 'feature_pairs'].includes(p.name))
      .map((p) => [p.name, []]),
  );
}

function StepSchema({ step }: { step: Preview['steps'][number] | undefined }) {
  if (!step) return null;
  return (
    <details>
      <summary>Schema di output e colonne generate</summary>
      <ul className="schema-list">
        {step.columns.map((column) => (
          <li key={column.name}>
            <code>{column.name}</code>
            <span>{column.type}</span>
            <span>
              {step.created.includes(column.name)
                ? 'Generata'
                : step.replaced.includes(column.name)
                  ? 'Sostituita'
                  : 'Originale'}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
