export interface ProjectFile {
  id: string;
  projectId: string;
  name: string;
  size: number;
  createdAt: string;
}
export function fileFormat(name: string) {
  const extension = name.includes('.')
    ? name.split('.').at(-1)?.toLowerCase()
    : '';
  if (extension === 'csv' || extension === 'parquet') return extension;
  return ['xlsx', 'xls', 'xlsb'].includes(extension || '') ? 'excel' : null;
}
