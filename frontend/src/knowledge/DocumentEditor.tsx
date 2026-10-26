import { useEffect, useRef } from 'react';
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
  $getSelection,
  $isRangeSelection,
  $createParagraphNode,
  FORMAT_TEXT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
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

function DocumentPlugins({
  readOnly,
  onChange,
}: {
  readOnly: boolean;
  onChange: (markdown: string) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);
  useEffect(() => {
    let previous = editor
      .getEditorState()
      .read(() => $convertToMarkdownString(MARKDOWN_TRANSFORMERS));
    return editor.registerUpdateListener(
      ({ editorState, dirtyElements, dirtyLeaves }) => {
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
  function block(kind: string) {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      $setBlocksType(selection, () =>
        kind === 'quote'
          ? $createQuoteNode()
          : kind === 'code'
            ? $createCodeNode()
            : kind === 'paragraph'
              ? $createParagraphNode()
              : $createHeadingNode(kind as 'h1' | 'h2' | 'h3'),
      );
    });
    editor.focus();
  }
  return (
    <>
      {!readOnly && (
        <div
          role="toolbar"
          aria-label="Formattazione documento"
          className="document-toolbar"
          onMouseDown={(event) => {
            if ((event.target as HTMLElement).closest('button'))
              event.preventDefault();
          }}
        >
          <select
            aria-label="Stile testo"
            defaultValue="paragraph"
            onChange={(event) => block(event.target.value)}
          >
            <option value="paragraph">Testo</option>
            <option value="h1">Titolo 1</option>
            <option value="h2">Titolo 2</option>
            <option value="h3">Titolo 3</option>
            <option value="quote">Citazione</option>
            <option value="code">Blocco di codice</option>
          </select>
          {(
            [
              ['bold', 'Grassetto', 'B'],
              ['italic', 'Corsivo', 'I'],
              ['strikethrough', 'Barrato', 'S'],
              ['code', 'Codice inline', '<>'],
            ] as const
          ).map(([format, label, text]) => (
            <button
              key={format}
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
            aria-label="Elenco puntato"
            onClick={() =>
              editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)
            }
          >
            • Lista
          </button>
          <button
            aria-label="Elenco numerato"
            onClick={() =>
              editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)
            }
          >
            1. Lista
          </button>
          <button
            aria-label="Collegamento"
            onClick={() => {
              const url = window.prompt(
                'URL del collegamento (https://, http:// o mailto:). Vuoto per rimuoverlo.',
              );
              if (url === null) return;
              if (url && !safeUrl(url)) {
                window.alert('URL non consentito');
                return;
              }
              editor.dispatchCommand(TOGGLE_LINK_COMMAND, url || null);
            }}
          >
            Link
          </button>
          <button
            aria-label="Annulla"
            onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
          >
            ↶
          </button>
          <button
            aria-label="Ripeti"
            onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
          >
            ↷
          </button>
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
    </LexicalComposer>
  );
}
