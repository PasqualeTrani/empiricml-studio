import { type NotebookPanel } from '@jupyterlab/notebook';
import { Widget } from '@lumino/widgets';

type Dataset = {
  id: string;
  name: string;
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
    const title = document.createElement('h3');
    title.textContent = dataset.name;
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Versione ${dataset.name}`);
    for (const version of dataset.versions) {
      const option = document.createElement('option');
      option.value = version.id;
      option.textContent = `${version.id.slice(0, 8)} · ${version.rows} righe · ${version.bytes} byte`;
      select.append(option);
    }
    const columns = document.createElement('p');
    const update = () => {
      columns.textContent =
        dataset.versions
          .find((v) => v.id === select.value)
          ?.columns.map((c) => c.name)
          .join(', ') || 'Dataset non ancora pronto';
    };
    select.onchange = update;
    update();
    const insert = document.createElement('button');
    insert.textContent = 'Inserisci codice di caricamento';
    insert.disabled = dataset.versions.length === 0;
    insert.onclick = () => {
      const name = dataset.name.replace(/[\r\n]/g, ' ');
      const source = `# ${name}\nfrom studio_data import load_dataset\n\ndf = load_dataset(${JSON.stringify(dataset.id)}, ${JSON.stringify(select.value)})\n# Use format='pandas' for Pandas, or studio_data.scan_dataset for lazy Polars.`;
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
    widget.node.append(title, select, columns, insert);
  }
  if (!datasets.length)
    widget.node.textContent = 'Nessun Dataset nel progetto.';
  return widget;
}
