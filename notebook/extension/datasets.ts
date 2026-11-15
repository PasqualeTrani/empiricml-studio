import { type NotebookPanel } from '@jupyterlab/notebook';
import { Widget } from '@lumino/widgets';

type Dataset = {
  id: string;
  name: string;
  currentVersionId: string | null;
  versions: {
    id: string;
    rows: number;
    bytes: number;
    columns: { name: string; dtype: string }[];
  }[];
};

export async function datasetPanel(base: string, panel: NotebookPanel) {
  const response = await fetch(`${base}studio/datasets`);
  if (!response.ok) throw new Error('Dataset unavailable');
  const { datasets } = (await response.json()) as { datasets: Dataset[] };
  const widget = new Widget();
  widget.id = `studio-datasets-${Date.now()}`;
  widget.title.label = 'Dataset';
  widget.title.closable = true;
  widget.addClass('studio-datasets');
  for (const dataset of datasets) {
    const insert = document.createElement('button');
    insert.textContent = dataset.name;
    insert.disabled = !dataset.versions.some(
      (version) => version.id === dataset.currentVersionId,
    );
    insert.onclick = () => {
      const name = dataset.name.replace(/[\r\n]/g, ' ');
      const source = `# ${name}\nfrom studio_data import scan_dataset\n\ndf = scan_dataset(${JSON.stringify(dataset.id)}, ${JSON.stringify(dataset.currentVersionId)})`;
      const model = panel.content.model;
      if (!model) return;
      const index = panel.content.activeCellIndex + 1;
      model.sharedModel.insertCell(index, {
        cell_type: 'code',
        source,
        metadata: {},
        outputs: [],
        execution_count: null,
      });
      panel.content.activeCellIndex = index;
      panel.content.mode = 'edit';
      panel.content.activate();
    };
    widget.node.append(insert);
  }
  if (!datasets.length)
    widget.node.textContent = 'Nessun Dataset nel progetto.';
  return widget;
}
