import { useEffect, useRef, useState } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ClickableLinkPlugin } from '@lexical/react/LexicalClickableLinkPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
} from '@lexical/markdown';
import {
  HeadingNode,
  QuoteNode,
  $createHeadingNode,
  $createQuoteNode,
} from '@lexical/rich-text';
import {
  ListNode,
  ListItemNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list';
import { LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { CodeNode, $createCodeNode } from '@lexical/code';
import { $setBlocksType } from '@lexical/selection';
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $createParagraphNode,
  FORMAT_TEXT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
  type LexicalEditor,
} from 'lexical';
import { MARKDOWN_TRANSFORMERS, safeUrl } from './markdownTransformers';

export const DOCUMENT_NODES = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  LinkNode,
  CodeNode,
];

type BlockKind =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'number'
  | 'quote'
  | 'code';

export const DOCUMENT_BLOCKS: {
  kind: BlockKind;
  label: string;
  symbol: string;
  hint: string;
}[] = [
  { kind: 'paragraph', label: 'Testo', symbol: 'T', hint: '' },
  { kind: 'h1', label: 'Titolo 1', symbol: 'H1', hint: '#' },
  { kind: 'h2', label: 'Titolo 2', symbol: 'H2', hint: '##' },
  { kind: 'h3', label: 'Titolo 3', symbol: 'H3', hint: '###' },
  { kind: 'bullet', label: 'Elenco puntato', symbol: '•', hint: '-' },
  { kind: 'number', label: 'Elenco numerato', symbol: '1.', hint: '1.' },
  { kind: 'quote', label: 'Citazione', symbol: '❝', hint: '>' },
  { kind: 'code', label: 'Blocco di codice', symbol: '<>', hint: '```' },
];

const INLINE_FORMATS = [
  ['bold', 'Grassetto', 'B'],
  ['italic', 'Corsivo', 'I'],
  ['strikethrough', 'Barrato', 'S'],
  ['code', 'Codice inline', '<>'],
] as const;

function createBlockNode(kind: Exclude<BlockKind, 'bullet' | 'number'>) {
  if (kind === 'quote') return $createQuoteNode();
  if (kind === 'code') return $createCodeNode();
  if (kind === 'paragraph') return $createParagraphNode();
  return $createHeadingNode(kind);
}

function ensureTargetBlock() {
  const selection = $getSelection();
  if ($isRangeSelection(selection)) {
    const top = selection.anchor.getNode().getTopLevelElement();
    if (top && top.getTextContent().trim() === '') return selection;
    if (top) {
      const next = $createParagraphNode();
      top.insertAfter(next);
      next.select();
      return $getSelection();
    }
  }
  const root = $getRoot();
  const last = root.getLastChild();
  if (last && last.getTextContent().trim() === '') {
    last.selectEnd();
    return $getSelection();
  }
  const next = $createParagraphNode();
  root.append(next);
  next.select();
  return $getSelection();
}

function applyBlock(editor: LexicalEditor, kind: BlockKind) {
  editor.update(() => {
    const selection = ensureTargetBlock();
    if (!$isRangeSelection(selection)) return;
    if (kind !== 'bullet' && kind !== 'number') {
      $setBlocksType(selection, () => createBlockNode(kind));
    }
  });
  if (kind === 'bullet') {
    editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
  }
  if (kind === 'number') {
    editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
  }
  editor.focus();
}

function promptLink(editor: LexicalEditor) {
  const url = window.prompt(
    'URL del collegamento (https://, http:// o mailto:). Vuoto per rimuoverlo.',
  );
  if (url === null) return;
  if (url && !safeUrl(url)) {
    window.alert('URL non consentito');
    return;
  }
  editor.dispatchCommand(TOGGLE_LINK_COMMAND, url || null);
}

function BlockMenu({
  editor,
  onClose,
}: {
  editor: LexicalEditor;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();
  const items = DOCUMENT_BLOCKS.filter(
    (item) =>
      !normalized ||
      item.label.toLowerCase().includes(normalized) ||
      item.symbol.toLowerCase().includes(normalized) ||
      item.hint.toLowerCase().includes(normalized),
  );
  const choose = (kind: BlockKind) => {
    onClose();
    applyBlock(editor, kind);
  };
  return (
    <div
      role="dialog"
      aria-label="Menu blocchi"
      className="document-block-popover"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
          editor.focus();
        }
      }}
    >
      <div className="document-block-menu">
        <p className="document-block-heading">Blocchi base</p>
        <div className="document-block-list">
          {items.map((item) => (
            <button
              key={item.kind}
              type="button"
              className="document-block-option"
              onClick={() => choose(item.kind)}
            >
              <span className="document-block-symbol" aria-hidden="true">
                {item.symbol}
              </span>
              <span className="document-block-label">{item.label}</span>
              {item.hint && (
                <span className="document-block-hint" aria-hidden="true">
                  {item.hint}
                </span>
              )}
            </button>
          ))}
          {items.length === 0 && (
            <p className="document-block-empty">Nessun elemento trovato</p>
          )}
        </div>
        <button
          type="button"
          className="document-block-close"
          onClick={() => {
            onClose();
            editor.focus();
          }}
        >
          <span>Chiudi menu</span>
          <span aria-hidden="true">esc</span>
        </button>
      </div>
      <input
        autoFocus
        aria-label="Filtra blocchi"
        placeholder="Digita per filtrare..."
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && items[0]) {
            event.preventDefault();
            choose(items[0].kind);
          }
        }}
        className="document-block-filter"
      />
    </div>
  );
}

function DocumentPlugins({
  readOnly,
  onChange,
}: {
  readOnly: boolean;
  onChange: (markdown: string) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    editor.setEditable(!readOnly);
    if (readOnly) {
      setMenuOpen(false);
      setHasSelection(false);
    }
  }, [editor, readOnly]);
  useEffect(() => {
    let previous = editor
      .getEditorState()
      .read(() => $convertToMarkdownString(MARKDOWN_TRANSFORMERS));
    return editor.registerUpdateListener(
      ({ editorState, dirtyElements, dirtyLeaves }) => {
        editorState.read(() => {
          const selection = $getSelection();
          setHasSelection(
            $isRangeSelection(selection) &&
              !selection.isCollapsed() &&
              selection.getTextContent().trim().length > 0,
          );
        });
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        const next = editorState.read(() =>
          $convertToMarkdownString(MARKDOWN_TRANSFORMERS),
        );
        if (next !== previous) {
          previous = next;
          callback.current(next);
        }
      },
    );
  }, [editor]);
  return (
    <>
      {!readOnly && (
        <div className="document-controls">
          <div className="document-gutter-actions">
            <button
              type="button"
              aria-label="Aggiungi blocco"
              aria-expanded={menuOpen}
              className="document-plus-button"
              onClick={() => setMenuOpen((open) => !open)}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Annulla"
              title="Annulla"
              className="document-history-button"
              onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
            >
              ↶
            </button>
            <button
              type="button"
              aria-label="Ripeti"
              title="Ripeti"
              className="document-history-button"
              onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
            >
              ↷
            </button>
          </div>
          {menuOpen && (
            <BlockMenu editor={editor} onClose={() => setMenuOpen(false)} />
          )}
          {hasSelection && (
            <div
              role="toolbar"
              aria-label="Formattazione documento"
              className="document-floating-toolbar"
              onMouseDown={(event) => {
                if ((event.target as HTMLElement).closest('button'))
                  event.preventDefault();
              }}
            >
              {INLINE_FORMATS.map(([format, label, text]) => (
                <button
                  key={format}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() =>
                    editor.dispatchCommand(FORMAT_TEXT_COMMAND, format)
                  }
                >
                  {text}
                </button>
              ))}
              <button
                type="button"
                aria-label="Collegamento"
                onClick={() => promptLink(editor)}
              >
                Link
              </button>
            </div>
          )}
        </div>
      )}
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin validateUrl={safeUrl} />
      <ClickableLinkPlugin disabled={!readOnly} newTab />
      <MarkdownShortcutPlugin transformers={MARKDOWN_TRANSFORMERS} />
    </>
  );
}

export default function DocumentEditor({
  initial,
  readOnly,
  onChange,
}: {
  initial: string;
  readOnly: boolean;
  onChange: (markdown: string) => void;
}) {
  return (
    <LexicalComposer
      initialConfig={{
        namespace: 'knowledge-document',
        nodes: DOCUMENT_NODES,
        onError: (error) => {
          throw error;
        },
        editorState: () =>
          $convertFromMarkdownString(
            initial,
            MARKDOWN_TRANSFORMERS,
            undefined,
            true,
          ),
        theme: {
          text: {
            bold: 'font-bold',
            italic: 'italic',
            strikethrough: 'line-through',
            code: 'document-inline-code',
          },
          code: 'document-code',
          link: 'document-link',
        },
      }}
    >
      <div className="document-editor-shell">
        <DocumentPlugins readOnly={readOnly} onChange={onChange} />
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className="document-body"
              aria-label="Corpo documento"
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
    </LexicalComposer>
  );
}
