import { ReadModeSelect } from './DatasetSettings';
import type { ProjectDataset } from './types';

export function ExtractFields({
  values,
  datasets,
  onChange,
}: {
  values: Record<string, unknown>;
  datasets: ProjectDataset[];
  onChange: (values: Record<string, unknown>) => void;
}) {
  return (
    <>
      <label>
        Dataset
        <select
          value={String(values.datasetId || '')}
          onChange={(event) =>
            onChange({ ...values, datasetId: event.target.value })
          }
        >
          <option value="">Scegli Dataset</option>
          {datasets
            .filter((d) => d.currentVersionId)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
        </select>
      </label>
      <ReadModeSelect
        value={values.readMode === 'all' ? 'all' : 'latest'}
        onChange={(readMode) => onChange({ ...values, readMode })}
      />
    </>
  );
}
