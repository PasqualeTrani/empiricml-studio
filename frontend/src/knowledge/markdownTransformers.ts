import {
  LINK,
  TRANSFORMERS,
  type TextMatchTransformer,
} from '@lexical/markdown';

export function safeUrl(url: string) {
  return (
    /^(https?:\/\/|mailto:)/i.test(url) &&
    !Array.from(url).some((character) => character.charCodeAt(0) <= 32)
  );
}
// Retain Lexical's full CommonMark captures while excluding media and unsafe URLs.
const allowedLink = String.raw`(?<!!)(?=\[[^\]]+\]\(\s*<?(?:https?:\/\/|mailto:))`;
const safeLink: TextMatchTransformer = {
  ...LINK,
  regExp: new RegExp(allowedLink + LINK.regExp!.source, 'i'),
  importRegExp: new RegExp(allowedLink + LINK.importRegExp!.source, 'i'),
};
export const MARKDOWN_TRANSFORMERS = TRANSFORMERS.map((transformer) =>
  transformer === LINK ? safeLink : transformer,
);
