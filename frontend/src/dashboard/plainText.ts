import { $getRoot, createEditor } from 'lexical';
import { $convertFromMarkdownString } from '@lexical/markdown';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { ListNode, ListItemNode } from '@lexical/list';
import { LinkNode } from '@lexical/link';
import { CodeNode } from '@lexical/code';
import { MARKDOWN_TRANSFORMERS } from '../knowledge/markdownTransformers';

export function legacyPlainText(markdown: string) {
  const editor = createEditor({
    namespace: 'dashboard-text-import',
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode],
    onError: (error) => {
      throw error;
    },
  });
  let text = markdown;
  editor.update(
    () => {
      $convertFromMarkdownString(
        markdown,
        MARKDOWN_TRANSFORMERS,
        undefined,
        true,
      );
      text = $getRoot().getTextContent();
    },
    { discrete: true },
  );
  return text;
}
