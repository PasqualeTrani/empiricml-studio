import {
  BaselinePreset,
  Catalog,
  Configuration,
  EditorSettings,
} from '../types/empiric';
import { hpoCounts } from './HpoSettings';
import { ParameterEditor } from './EditorControls';

export function multiRunReady(settings: EditorSettings) {
  return (
    !!settings.parameter &&
    settings.values.length >= 2 &&
    settings.values.every((value) => value !== undefined) &&
    new Set(settings.values.map((value) => JSON.stringify(value))).size ===
      settings.values.length
  );
}

export function LaunchSettings({
  settings,
  onChange,
}: {
  settings: EditorSettings;
  onChange: (settings: EditorSettings) => void;
}) {
  return (
    <label>
      Modalità esperimento
      <select
        value={settings.mode}
        onChange={(event) =>
          onChange({
            ...settings,
            mode: event.target.value as EditorSettings['mode'],
          })
        }
      >
        <option value="single">Singolo</option>
        <option value="baseline">Baseline</option>
        <option value="multi-run">Multi-run</option>
        <option value="hpo">HPO</option>
      </select>
    </label>
  );
}

export function MultiRunSettings({
  settings,
  catalog,
  config,
  onChange,
}: {
  settings: EditorSettings;
  catalog: Catalog | null;
  config: Configuration;
  onChange: (settings: EditorSettings) => void;
}) {
  const parameters = (catalog?.models[config.modelAlgorithm] || []).filter(
    (p) => p.editable !== false,
  );
  const selected = parameters.find((p) => p.name === settings.parameter);
  return (
    <fieldset>
      <legend>Valori multi-run</legend>
      <label>
        Parametro da variare
        <select
          value={settings.parameter}
          onChange={(event) =>
            onChange({
              ...settings,
              parameter: event.target.value,
              values: [undefined, undefined],
            })
          }
        >
          <option value="">Seleziona parametro</option>
          {parameters.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
      </label>
      {selected && (
        <>
          {settings.values.map((value, index) => (
            <div key={`${selected.name}-${index}`} className="multi-run-value">
              <ParameterEditor
                parameter={{
                  ...selected,
                  name: `Valore ${index + 1}`,
                  required: true,
                }}
                value={value}
                onChange={(next) =>
                  onChange({
                    ...settings,
                    values: settings.values.map((v, i) =>
                      i === index ? next : v,
                    ),
                  })
                }
              />
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...settings,
                    values: settings.values.filter((_, i) => i !== index),
                  })
                }
              >
                Rimuovi valore {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({ ...settings, values: [...settings.values, undefined] })
            }
          >
            Aggiungi valore
          </button>
        </>
      )}
      <p>
        {settings.values.length} esperimenti in coda sequenziale. Inserisci
        almeno due valori distinti.
      </p>
    </fieldset>
  );
}

export function BaselineList({ presets }: { presets: BaselinePreset[] }) {
  return (
    <>
      <p>
        {presets.length} baseline EmpiricML {presets[0]?.version}, nell’ordine
        nativo. Le trasformazioni comuni precedono il preprocessing di ciascun
        modello.
      </p>
      <ol>
        {presets.map((preset) => (
          <li key={preset.id}>
            <strong>{preset.modelAlgorithm}</strong>:{' '}
            {preset.preprocessing.map((step) => step.name).join(' → ') ||
              'Nessun preprocessing'}
          </li>
        ))}
      </ol>
      <p>
        Ricette native con controlli Studio: CPU e thread limitati, probabilità
        SVC abilitate, early stopping disattivato e artefatti per fold.
      </p>
    </>
  );
}

export function LaunchButton({
  settings,
  disabled,
}: {
  settings: EditorSettings;
  disabled: boolean;
}) {
  const hpo = hpoCounts(settings.hpo);
  const count =
    settings.mode === 'hpo'
      ? hpo.trials
      : settings.mode === 'baseline'
        ? 10
        : settings.values.length;
  return (
    <button
      className="primary-action"
      disabled={
        disabled ||
        (settings.mode === 'multi-run' && !multiRunReady(settings)) ||
        (settings.mode === 'hpo' && !hpo.valid)
      }
    >
      {settings.mode === 'single'
        ? 'Avvia esperimento'
        : `Avvia ${count} esperimenti`}
    </button>
  );
}
