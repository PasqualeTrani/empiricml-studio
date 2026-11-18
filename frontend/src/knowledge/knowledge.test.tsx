import { ResourceWindow } from '../components/ResourceWindow';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEditor } from 'lexical';
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
} from '@lexical/markdown';
import { ApiError } from '../api';
import { Autosave } from './autosave';
import { navigateStudio } from './navigation';
import {
  CATALOG,
  addElement,
  connectionPath,
  endpointPosition,
  removeElements,
  snapEndpoint,
  textCapable,
  textTarget,
} from './geometry';
import { COLORS, type Definition, type Document } from './types';
import { DiagramCatalog } from './DiagramCatalog';
import DocumentEditor, {
  DOCUMENT_BLOCKS,
  DOCUMENT_NODES,
} from './DocumentEditor';
import { MARKDOWN_TRANSFORMERS, safeUrl } from './markdownTransformers';
import { importMarkdown, markdownFilename } from './markdownFiles';

const initial: Document = {
  id: 'doc',
  projectId: 'project',
  title: 'Notes',
  markdown: 'Initial',
  revision: 1,
  createdAt: '',
  updatedAt: '',
};
const empty: Definition = { version: 1, shapes: [], connections: [] };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(() => vi.useRealTimers());

describe('autosave', () => {
  it('debounces and serializes edits without replacing newer local content', async () => {
    vi.useFakeTimers();
    const first = deferred<Document>();
    const writer = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockImplementationOnce(async (value, revision) => ({
        ...value,
        revision: revision + 1,
      }));
    const save = new Autosave(initial, writer);
    save.edit({ ...initial, markdown: 'First' });
    await vi.advanceTimersByTimeAsync(599);
    expect(writer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(writer).toHaveBeenCalledTimes(1);
    save.edit({ ...initial, markdown: 'Latest' });
    await vi.advanceTimersByTimeAsync(600);
    expect(writer).toHaveBeenCalledTimes(1);
    expect(save.state.status).toBe('saving');
    first.resolve({ ...initial, markdown: 'First', revision: 2 });
    await save.flush();
    expect(writer).toHaveBeenLastCalledWith(
      expect.objectContaining({ markdown: 'Latest' }),
      2,
    );
    expect((save.state.value as Document).markdown).toBe('Latest');
    expect(save.state.status).toBe('saved');
  });
  it('warns when reverting to the saved body while a different body is still in flight', async () => {
    const first = deferred<Document>();
    const writer = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockImplementation(async (value, revision) => ({
        ...value,
        revision: revision + 1,
      }));
    const save = new Autosave(initial, writer);
    save.edit({ ...initial, markdown: 'In flight' });
    const pending = save.flush();
    save.edit(initial);
    expect(save.dirty).toBe(false);
    expect(save.needsProtection).toBe(true);
    first.resolve({ ...initial, markdown: 'In flight', revision: 2 });
    await pending;
    expect(writer).toHaveBeenLastCalledWith(
      expect.objectContaining({ markdown: 'Initial' }),
      2,
    );
    expect(save.needsProtection).toBe(false);
  });
  it('retries the desired body after a lost response even when it matches the original body', async () => {
    let reject!: (error: Error) => void;
    const writer = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_, fail) => {
            reject = fail;
          }),
      )
      .mockResolvedValue({ ...initial, revision: 2 });
    const save = new Autosave(initial, writer);
    save.edit({ ...initial, markdown: 'Possibly committed' });
    const pending = save.flush();
    save.edit(initial);
    reject(new Error('Response lost'));
    expect(await pending).toBe(false);
    expect(await save.flush()).toBe(true);
    expect(writer).toHaveBeenCalledTimes(2);
    expect(writer).toHaveBeenLastCalledWith(
      expect.objectContaining({ markdown: 'Initial' }),
      1,
    );
  });
  it('retains failed edits, retries explicitly, and stops on conflicts', async () => {
    const writer = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockRejectedValueOnce(new ApiError('Conflict', 409));
    const save = new Autosave(initial, writer);
    save.edit({ ...initial, title: 'Local' });
    expect(await save.flush()).toBe(false);
    expect(save.state.status).toBe('error');
    expect(save.state.value.title).toBe('Local');
    expect(await save.flush()).toBe(false);
    expect(save.state.status).toBe('conflict');
    save.edit({ ...initial, title: 'Still local' });
    expect(await save.flush()).toBe(false);
    expect(writer).toHaveBeenCalledTimes(2);
  });
  it('retries a transient failure successfully and prevents navigation after a failed flush', async () => {
    const writer = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockImplementation(async (value, revision) => ({
        ...value,
        revision: revision + 1,
      }));
    const save = new Autosave(initial, writer);
    save.edit({ ...initial, markdown: 'Retained' });
    const action = vi.fn();
    const guard = (event: Event) =>
      (event as CustomEvent).detail.waitUntil(save.flush());
    window.addEventListener('studio-before-navigate', guard);
    try {
      await navigateStudio(action);
      expect(action).not.toHaveBeenCalled();
      expect(save.dirty).toBe(true);
      expect(await save.flush()).toBe(true);
      expect(save.state.status).toBe('saved');
      expect(save.dirty).toBe(false);
    } finally {
      window.removeEventListener('studio-before-navigate', guard);
    }
  });
  it('opening and returning to the saved value do not write', async () => {
    const writer = vi.fn();
    const save = new Autosave(initial, writer);
    await save.flush();
    save.edit({ ...initial, title: 'Temporary' });
    save.edit(initial);
    await save.flush();
    expect(writer).not.toHaveBeenCalled();
    expect(save.state.status).toBe('saved');
  });
  it('waits for immediate navigation and respects legacy synchronous cancellation', async () => {
    const pending = deferred<boolean>();
    const action = vi.fn();
    const guard = (event: Event) =>
      (event as CustomEvent).detail.waitUntil(pending.promise);
    window.addEventListener('studio-before-navigate', guard);
    const result = navigateStudio(action);
    expect(action).not.toHaveBeenCalled();
    pending.resolve(true);
    await result;
    expect(action).toHaveBeenCalledOnce();
    window.removeEventListener('studio-before-navigate', guard);
    const cancel = (event: Event) => event.preventDefault();
    window.addEventListener('studio-before-navigate', cancel);
    await navigateStudio(action);
    expect(action).toHaveBeenCalledOnce();
    window.removeEventListener('studio-before-navigate', cancel);
  });
});

describe('diagram geometry', () => {
  it('creates all ten elements with all seven colors and free connections', () => {
    expect(CATALOG).toHaveLength(10);
    expect(COLORS).toHaveLength(7);
    for (const color of COLORS) {
      const diagram = CATALOG.reduce(
        (value, item) =>
          addElement(value, item.kind, { x: -50, y: 100 }, color),
        empty,
      );
      expect(diagram.shapes).toHaveLength(6);
      expect(diagram.connections).toHaveLength(4);
      expect(
        [...diagram.shapes, ...diagram.connections].every(
          (item) => item.color === color,
        ),
      ).toBe(true);
      expect(
        diagram.connections.every(
          (item) => 'x' in item.start && 'x' in item.end,
        ),
      ).toBe(true);
    }
  });
  it('snaps, follows moved/resized shapes and detaches at the last position on deletion', () => {
    let diagram = addElement(empty, 'rectangle', { x: 100, y: 100 }, COLORS[0]);
    diagram = addElement(
      diagram,
      'curved-arrow',
      { x: 100, y: 100 },
      COLORS[0],
    );
    const shape = diagram.shapes[0];
    const endpoint = snapEndpoint(
      { x: shape.x, y: shape.y + 70 },
      diagram.shapes,
      10,
    );
    diagram.connections[0].start = endpoint;
    diagram.shapes[0] = { ...shape, x: 50, height: 300 };
    expect(endpointPosition(endpoint, diagram.shapes)).toEqual({
      x: 50,
      y: shape.y + 150,
    });
    const removed = removeElements(diagram, new Set([shape.id]));
    expect(removed.connections[0].start).toEqual({ x: 50, y: shape.y + 150 });
    expect(removed.shapes).toHaveLength(0);
    expect(connectionPath(removed.connections[0], [])).toContain('Q');
  });
  it('recognizes text fields and dialogs to protect them from canvas shortcuts', () => {
    for (const tag of ['input', 'textarea', 'select'])
      expect(textTarget(document.createElement(tag))).toBe(true);
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.setAttribute('contenteditable', 'true');
    expect(textTarget(editor)).toBe(true);
    expect(textTarget(document.createElement('button'))).toBe(false);
    const window = document.createElement('section');
    window.setAttribute('role', 'dialog');
    window.className = 'resource-window';
    const canvas = window.appendChild(document.createElement('button'));
    expect(textTarget(canvas)).toBe(false);
    window.className = 'editor-overlay';
    expect(textTarget(canvas)).toBe(true);
  });
  it('renders symbol toolbar modes and contextual element character style menu', () => {
    const diagram = addElement(
      empty,
      'rectangle',
      { x: 100, y: 100 },
      COLORS[0],
    );
    const shape = diagram.shapes[0];
    expect(textCapable(shape)).toBe(true);
    expect(shape.bold).toBe(false);
    expect(shape.italic).toBe(false);
    expect(shape.strikethrough).toBe(false);
    const updateShape = vi.fn();
    const setLocked = vi.fn();
    const setTool = vi.fn();
    render(
      <DiagramCatalog
        color={COLORS[0]}
        setColor={vi.fn()}
        locked={false}
        setLocked={setLocked}
        tool="select"
        setTool={setTool}
        add={vi.fn()}
        selected={shape}
        definition={diagram}
        updateShape={updateShape}
        updateConnection={vi.fn()}
      />,
    );
    expect(
      screen
        .getByRole('button', { name: 'Blocca modifiche' })
        .getAttribute('aria-pressed'),
    ).toBe('false');
    expect(
      screen.getByRole('button', { name: 'Mano' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(
      screen
        .getByRole('button', { name: 'Seleziona' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('region', { name: 'Menu elemento' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Grassetto' }));
    expect(updateShape).toHaveBeenCalledWith(shape.id, { bold: true });
    fireEvent.click(screen.getByRole('button', { name: 'Corsivo' }));
    expect(updateShape).toHaveBeenCalledWith(shape.id, { italic: true });
    fireEvent.click(screen.getByRole('button', { name: 'Barrato' }));
    expect(updateShape).toHaveBeenCalledWith(shape.id, { strikethrough: true });
    fireEvent.click(screen.getByRole('button', { name: 'Blocca modifiche' }));
    expect(setLocked).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Mano' }));
    expect(setTool).toHaveBeenCalledWith('hand');
  });
});

describe('Markdown', () => {
  it('imports UTF-8 with a separate filename title and rejects invalid files', async () => {
    const file = {
      name: 'Résumé.md',
      size: 20,
      arrayBuffer: async () => new TextEncoder().encode('# 🧪').buffer,
    } as File;
    expect(await importMarkdown(file)).toEqual({
      title: 'Résumé',
      markdown: '# 🧪',
    });
    await expect(
      importMarkdown({ ...file, name: 'image.png' } as File),
    ).rejects.toThrow('.md');
    await expect(
      importMarkdown({ ...file, size: 2_000_001 } as File),
    ).rejects.toThrow('2 MB');
    await expect(
      importMarkdown({
        ...file,
        arrayBuffer: async () => new Uint8Array([255]).buffer,
      } as File),
    ).rejects.toThrow();
  });
  it('roundtrips supported formatting, Unicode and literal unsupported content', () => {
    const markdown =
      '# Résumé 🧪\n\n**bold** and *italic* and ~~strike~~ and `code`\n\n- one\n- two\n\n1. first\n2. second\n\n> quote\n\n```js\nconst n = 1;\n```\n\n[Safe](https://example.com)\n\n![image](https://example.com/image.png)\n\n<video src="https://example.com/movie"></video>\n\n| a | b |\n| - | - |';
    const editor = createEditor({
      nodes: DOCUMENT_NODES,
      onError: (error) => {
        throw error;
      },
    });
    editor.update(
      () =>
        $convertFromMarkdownString(
          markdown,
          MARKDOWN_TRANSFORMERS,
          undefined,
          true,
        ),
      { discrete: true },
    );
    const result = editor
      .getEditorState()
      .read(() => $convertToMarkdownString(MARKDOWN_TRANSFORMERS));
    for (const text of [
      'Résumé 🧪',
      '**bold**',
      '*italic*',
      '~~strike~~',
      '`code`',
      '> quote',
      'const n = 1;',
      '[Safe](https://example.com)',
      '![image](https://example.com/image.png)',
      '<video src=',
      '| a | b |',
    ])
      expect(result).toContain(text);
    expect(markdownFilename('A/B 🧪')).toBe('A-B 🧪.md');
  });
  it('does not save on opening or entering reading mode and never mounts media or HTML', async () => {
    const onChange = vi.fn();
    const markdown =
      '![pic](https://example.com/image.png)\n\n<script>alert(1)</script>\n\n[bad](javascript:alert)';
    const view = render(
      <DocumentEditor
        initial={markdown}
        readOnly={false}
        onChange={onChange}
      />,
    );
    await waitFor(() =>
      expect(
        screen.getByRole('textbox', { name: 'Corpo documento' }).textContent,
      ).toContain('![pic]'),
    );
    expect(
      view.container.querySelector('img, video, script, iframe'),
    ).toBeNull();
    expect(view.container.querySelector('a[href^="javascript:"]')).toBeNull();
    view.rerender(
      <DocumentEditor initial={markdown} readOnly onChange={onChange} />,
    );
    await act(async () => {});
    expect(onChange).not.toHaveBeenCalled();
    expect(safeUrl('javascript:alert(1)')).toBe(false);
    expect(safeUrl('https://example.com')).toBe(true);
  });
  it('opens the Notion-style + block menu, filters blocks, and inserts new block elements', async () => {
    const onChange = vi.fn();
    render(<DocumentEditor initial="" readOnly={false} onChange={onChange} />);
    expect(DOCUMENT_BLOCKS).toHaveLength(8);
    const plusButton = screen.getByRole('button', { name: 'Aggiungi blocco' });
    fireEvent.click(plusButton);
    expect(screen.getByRole('dialog', { name: 'Menu blocchi' })).toBeTruthy();
    const filter = screen.getByRole('textbox', { name: 'Filtra blocchi' });
    fireEvent.change(filter, { target: { value: 'Titolo 2' } });
    expect(screen.getByRole('button', { name: /Titolo 2/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Citazione/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Titolo 2/ }));
    expect(screen.queryByRole('dialog', { name: 'Menu blocchi' })).toBeNull();
    fireEvent.click(plusButton);
    fireEvent.click(screen.getByRole('button', { name: /Chiudi menu/ }));
    expect(screen.queryByRole('dialog', { name: 'Menu blocchi' })).toBeNull();
  });
});

it('preserves mixed selections and detaches surviving connections in one undoable deletion', async () => {
  const { updateSelection } = await import('./diagramFlow');
  const { renderHook } = await import('@testing-library/react');
  const { useDiagramHistory } = await import('./useDiagramHistory');
  let definition = addElement(
    empty,
    'rectangle',
    { x: 100, y: 100 },
    COLORS[0],
  );
  definition = addElement(definition, 'line', { x: 200, y: 200 }, COLORS[0]);
  definition = addElement(definition, 'arrow', { x: 300, y: 200 }, COLORS[0]);
  definition.connections[1].start = {
    shapeId: definition.shapes[0].id,
    port: 'right',
  };
  const selection = updateSelection(new Set([definition.shapes[0].id]), [
    { type: 'select', id: definition.connections[0].id, selected: true },
  ]);
  expect(selection.size).toBe(2);
  const history = renderHook(() => useDiagramHistory(definition, vi.fn()));
  act(() =>
    history.result.current.change(
      removeElements(history.result.current.value, selection),
    ),
  );
  expect(history.result.current.value.shapes).toHaveLength(0);
  expect(history.result.current.value.connections).toHaveLength(1);
  expect(history.result.current.value.connections[0].start).not.toHaveProperty(
    'shapeId',
  );
  act(() => history.result.current.undo());
  expect(history.result.current.value).toEqual(definition);
});

it.each(['%PDF-1.7', 'hello\u0000world', '{\\rtf1 document}', '\u001b[0m'])(
  'rejects disguised Markdown %s',
  async (content) => {
    const bytes = new TextEncoder().encode(content);
    await expect(
      importMarkdown({
        name: 'notes.md',
        size: bytes.length,
        arrayBuffer: async () => bytes.buffer,
      } as File),
    ).rejects.toThrow(/binari/);
  },
);

it('exposes navigation only in hand/select modes and selection only in select mode', async () => {
  const { navigationOptions } = await import('./diagramFlow');
  expect(navigationOptions('lock')).toMatchObject({
    panOnDrag: false,
    panOnScroll: false,
    zoomOnScroll: false,
    zoomOnPinch: false,
    zoomOnDoubleClick: false,
    panActivationKeyCode: null,
    selectionOnDrag: false,
    disableKeyboardA11y: true,
  });
  expect(navigationOptions('hand')).toMatchObject({
    panOnDrag: true,
    panOnScroll: false,
    zoomOnScroll: true,
    selectionOnDrag: false,
    disableKeyboardA11y: true,
  });
  expect(navigationOptions('select')).toMatchObject({
    panOnDrag: [1],
    panActivationKeyCode: 'Space',
    selectionOnDrag: true,
    multiSelectionKeyCode: ['Shift', 'Control', 'Meta'],
    disableKeyboardA11y: false,
  });
});

it('closes through the window X after autosave and uses action icons', async () => {
  const { KnowledgePage } = await import('./KnowledgePage');
  const pending = deferred<Response>();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => pending.promise),
  );
  const close = vi.fn();
  try {
    render(
      <ResourceWindow title="Document" onClose={close}>
        <KnowledgePage initial={initial} onClose={close} />
      </ResourceWindow>,
    );
    expect(
      screen.queryByRole('button', { name: 'Torna alla raccolta' }),
    ).toBeNull();
    const back = screen.getByRole('button', { name: 'Chiudi finestra' });
    expect(
      screen
        .getByRole('button', { name: 'Passa alla lettura' })
        .querySelector('.lucide-lock'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Passa alla lettura' }));
    expect(
      screen
        .getByRole('button', { name: 'Passa alla modifica' })
        .querySelector('.lucide-pencil'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Passa alla modifica' }),
    );
    expect(screen.queryByText('Salvato')).toBeNull();
    fireEvent.change(await screen.findByLabelText('Titolo documento'), {
      target: { value: 'Updated' },
    });
    expect(screen.getByText('Modifiche da salvare')).toBeTruthy();
    fireEvent.click(back);
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByText('Salvataggio…')).toBeTruthy();
    await act(async () =>
      pending.resolve(
        new Response(
          JSON.stringify({ ...initial, title: 'Updated', revision: 2 }),
        ),
      ),
    );
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Salvato')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('hides ordinary Schema save status while retaining errors and retry', async () => {
  const { KnowledgePage } = await import('./KnowledgePage');
  const pending = deferred<Response>();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => pending.promise),
  );
  try {
    render(
      <KnowledgePage
        initial={{
          id: 'schema',
          projectId: 'project',
          title: 'Schema',
          revision: 1,
          createdAt: '',
          updatedAt: '',
          definition: empty,
        }}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(await screen.findByLabelText('Titolo Schema'), {
      target: { value: 'Changed' },
    });
    expect(screen.queryByText('Modifiche da salvare')).toBeNull();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByText('Salvataggio…')).toBeNull();
    await act(async () =>
      pending.resolve(
        new Response(JSON.stringify({ detail: 'Save failed' }), {
          status: 500,
        }),
      ),
    );
    expect(await screen.findByText('Errore di salvataggio')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
