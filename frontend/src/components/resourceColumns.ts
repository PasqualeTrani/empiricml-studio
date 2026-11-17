import { formatTimestamp } from './formatTimestamp';
import { megabytes, type ResourceColumn } from './ResourceTable';

export function fileColumns<T extends { createdAt: string }>(
  name: (item: T) => string,
  size: (item: T) => number | undefined,
): ResourceColumn<T>[] {
  return [
    { label: 'Nome', value: name },
    {
      label: 'Creazione (UTC)',
      value: (item) => Date.parse(item.createdAt),
      render: (item) => formatTimestamp(item.createdAt),
    },
    {
      label: 'Dimensione (MB)',
      value: size,
      render: (item) => megabytes(size(item)),
    },
  ];
}
