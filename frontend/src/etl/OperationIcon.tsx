import pipeline from '../assets/navigation/pipelines.svg?no-inline';
import custom_function from './icons/custom_function.svg?no-inline';
import extract from './icons/extract.svg?no-inline';
import select from './icons/select.svg?no-inline';
import drop from './icons/drop.svg?no-inline';
import rename from './icons/rename.svg?no-inline';
import cast from './icons/cast.svg?no-inline';
import calculate from './icons/calculate.svg?no-inline';
import filter from './icons/filter.svg?no-inline';
import sort from './icons/sort.svg?no-inline';
import slice from './icons/slice.svg?no-inline';
import unique from './icons/unique.svg?no-inline';
import drop_nulls from './icons/drop_nulls.svg?no-inline';
import fill from './icons/fill.svg?no-inline';
import text from './icons/text.svg?no-inline';
import date from './icons/date.svg?no-inline';
import join from './icons/join.svg?no-inline';
import union from './icons/union.svg?no-inline';
import aggregate from './icons/aggregate.svg?no-inline';
import window from './icons/window.svg?no-inline';
import pivot from './icons/pivot.svg?no-inline';
import unpivot from './icons/unpivot.svg?no-inline';
import explode from './icons/explode.svg?no-inline';

export const OPERATION_ICONS: Record<string, string> = {
  pipeline,
  custom_function,
  extract,
  select,
  drop,
  rename,
  cast,
  calculate,
  filter,
  sort,
  slice,
  unique,
  drop_nulls,
  fill,
  text,
  date,
  join,
  union,
  aggregate,
  window,
  pivot,
  unpivot,
  explode,
};

export function OperationIcon({
  operation,
  size = 32,
}: {
  operation: string;
  size?: number;
}) {
  return (
    <img
      className="etl-operation-icon"
      src={OPERATION_ICONS[operation]}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}
