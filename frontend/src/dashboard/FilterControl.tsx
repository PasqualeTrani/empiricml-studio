import { CategoryChoices } from './CategoryChoices';
import { numeric } from './FilterConfiguration';
import type { FilterContextValue } from './FilterItem';
import type { Filter, Item, Scalar } from './types';
interface ControlProps {
  title: string;
  values: Scalar[];
  update: (values: Scalar[] | null) => void;
}
function currentFilter(item: Item, saved?: Filter) {
  return saved?.column === item.filter?.column &&
    saved?.op === item.filter?.op &&
    saved?.datasetId === item.datasetId
    ? saved
    : undefined;
}
export function FilterControl({
  item,
  type,
  context,
}: {
  item: Item;
  type: string;
  context: FilterContextValue;
}) {
  const config = item.filter!;
  const value = currentFilter(item, context.byItem[item.id]);
  const update = (values: Scalar[] | null) =>
    context.onChange(
      item.id,
      values === null
        ? null
        : {
            column: config.column,
            op: config.op,
            datasetId: item.datasetId,
            values,
          },
    );
  const props = { title: item.title, values: value?.values || [], update };
  if (config.op === 'in')
    return (
      <CategoryChoices
        item={item}
        context={context}
        selected={props.values}
        onChange={(values) => update(values.length ? values : null)}
      />
    );
  if (config.op === 'contains') return <ContainsControl {...props} />;
  if (config.op === 'range') return <RangeControl {...props} type={type} />;
  return (
    <label>
      <input
        type="checkbox"
        checked={!!value}
        onChange={(event) => update(event.target.checked ? [] : null)}
      />
      {config.op === 'missing'
        ? 'Solo valori mancanti'
        : 'Solo valori presenti'}
    </label>
  );
}
function ContainsControl({ title, values, update }: ControlProps) {
  return (
    <input
      aria-label={`Contiene: ${title}`}
      value={String(values[0] ?? '')}
      onChange={(event) =>
        update(event.target.value ? [event.target.value] : null)
      }
    />
  );
}
function inputType(type: string) {
  if (numeric(type)) return 'number';
  if (type === 'Date') return 'date';
  if (type === 'Time') return 'time';
  return 'datetime-local';
}
function RangeControl({
  title,
  type,
  values,
  update,
}: ControlProps & { type: string }) {
  function change(index: number, input: string) {
    const next = values.length ? [...values] : [null, null];
    next[index] = input === '' ? null : numeric(type) ? Number(input) : input;
    update(next.every((value) => value === null) ? null : next);
  }
  return (
    <div className="dashboard-filter-range">
      {['Minimo', 'Massimo'].map((label, index) => (
        <label key={label}>
          {label}
          <input
            aria-label={`${label}: ${title}`}
            type={inputType(type)}
            step="any"
            value={values[index] == null ? '' : String(values[index])}
            onChange={(event) => change(index, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
