import { TargetTransformControl } from './TargetTransformControl';
import { HpoSettingsPanel } from './HpoSettings';
import { Laboratory } from '../types/empiric';
import { usePipelineEditor } from '../hooks/usePipelineEditor';
import { FeaturePicker } from './FeaturePicker';
import { BaselineList, MultiRunSettings } from './LaunchSettings';
import { ModelChoice } from './ModelChoice';
import { ModelParameters, EarlyStoppingSettings } from './ModelSettings';

export function ExperimentModel({
  editor,
  laboratory,
}: {
  laboratory: Laboratory;
  editor: ReturnType<typeof usePipelineEditor>;
}) {
  const { config, catalog, change, available } = editor;
  const settings = config.editor || {
    mode: 'single',
    parameter: '',
    values: [],
  };
  const baseline = settings.mode === 'baseline';
  const fixedRecipe = !!config.baselinePresetId;
  const multiRun = settings.mode === 'multi-run';
  return (
    <>
      <section
        className="pipeline-model creation-column"
        aria-labelledby="pipeline-model-heading"
      >
        <h3 id="pipeline-model-heading">Modello</h3>
        {baseline ? (
          <BaselineList presets={catalog?.baselines || []} />
        ) : (
          <ModelChoice catalog={catalog} config={config} change={change} />
        )}
        <FeaturePicker
          label="Feature del modello"
          values={config.features}
          available={available(config.steps.length)}
          generated={editor.generated(config.steps.length)}
          status={editor.schemaStatus(config.steps.length)}
          onChange={(features) => change({ features })}
        />
      </section>
      <section className="creation-column" aria-labelledby="parameters-heading">
        <h3 id="parameters-heading">Parametri e training</h3>
        {multiRun && (
          <MultiRunSettings
            settings={settings}
            catalog={catalog}
            config={config}
            onChange={(editor) => change({ editor })}
          />
        )}
        {settings.mode === 'hpo' && settings.hpo && (
          <HpoSettingsPanel
            settings={settings.hpo}
            laboratory={laboratory}
            parameters={catalog?.models[config.modelAlgorithm] || []}
            onChange={(hpo) => change({ editor: { ...settings, hpo } })}
          />
        )}
        {fixedRecipe && (
          <p>
            Ricetta baseline: {config.baselinePresetId}. Parametri fissi; cambia
            modello per modificarli.
          </p>
        )}
        {laboratory.problem === 'regression' && (
          <TargetTransformControl
            value={config.targetTransform}
            onChange={(targetTransform) => change({ targetTransform })}
          />
        )}
        {!baseline && !fixedRecipe && (
          <ModelParameters
            varyingParameter={multiRun ? settings.parameter : undefined}
            catalog={catalog}
            config={config}
            change={change}
          />
        )}
        <EarlyStoppingSettings
          config={config}
          change={change}
          enabled={
            !baseline &&
            !fixedRecipe &&
            !!catalog?.modelMetadata?.[config.modelAlgorithm]?.earlyStopping
          }
        />
      </section>
    </>
  );
}
