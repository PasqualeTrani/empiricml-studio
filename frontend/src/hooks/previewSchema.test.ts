import { expect, it } from 'vitest';
import { Dataset, Preview } from '../types/empiric';
import { schemaAccessors } from './previewSchema';

const columns = (names: string[]) =>
  names.map((name) => ({ name, type: 'Float64' }));
const dataset = {
  columns: columns([' original ', 'y', '__studio_row_id__']),
} as Dataset;

it('offers only the incoming schema, excluding removed, protected and downstream columns', () => {
  const preview = {
    steps: [
      { columns: columns(['upstream', 'y', '__studio_row_id__']) },
      { columns: columns(['downstream', 'y', '__studio_row_id__']) },
    ],
  } as Preview;
  const schema = schemaAccessors(dataset, preview, 'y', 'Ready');
  expect(schema.available(0)).toEqual([' original ']);
  expect(schema.available(1)).toEqual(['upstream']);
  expect(schema.generated(1)).toEqual(['upstream']);
  expect(schema.available(2)).toEqual(['downstream']);
});

it('never substitutes original columns for a missing upstream preview', () => {
  const schema = schemaAccessors(dataset, null, 'y', 'Preview failed');
  expect(schema.available(1)).toEqual([]);
  expect(schema.schemaStatus(1)).toBe('Preview failed');
  expect(schema.available(0)).toEqual([' original ']);
  expect(schemaAccessors(null, null, 'y', '').schemaStatus(0)).toBe(
    'Caricamento dataset…',
  );
});
