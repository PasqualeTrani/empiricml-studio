import { InputDialog, showErrorMessage } from '@jupyterlab/apputils';
import type { NotebookPanel } from '@jupyterlab/notebook';

export async function saveCopy(panel: NotebookPanel, base: string) {
  const choice = await InputDialog.getText({
    title: 'Salva una copia',
    text: `${panel.title.label.replace(/\.ipynb$/, '')} · Copia`,
  });
  if (!choice.button.accept || !choice.value) return false;
  try {
    const response = await fetch(`${base}studio/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: panel.context.path,
        title: choice.value,
        document: panel.content.model?.toJSON(),
      }),
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (panel.content.model) panel.content.model.dirty = false;
    window.location.href = `${base}notebooks/${result.path}`;
    return true;
  } catch (error) {
    await showErrorMessage(
      'Salvataggio della copia non riuscito',
      error as Error,
    );
    return false;
  }
}
