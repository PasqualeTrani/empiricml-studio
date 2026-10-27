export async function importMarkdown(file: File) {
  if (!file.name.toLowerCase().endsWith('.md'))
    throw new Error('Seleziona un file .md');
  if (file.size > 2_000_000) throw new Error('Il documento supera 2 MB');
  const markdown = new TextDecoder('utf-8', { fatal: true }).decode(
    await file.arrayBuffer(),
  );
  if (
    Array.from(markdown).some((char) => {
      const code = char.charCodeAt(0);
      return (
        (code < 32 && !'\t\n\r'.includes(char)) || (code >= 127 && code <= 159)
      );
    }) ||
    /^(?:%PDF-|\{\\rtf|GIF8[79]a|\x89PNG|\x7fELF|MZ|SQLite format 3|<\?xml|<!doctype html|<html\b|<svg\b)/i.test(
      markdown.replace(/^[\ufeff \t\r\n]+/, ''),
    )
  ) {
    throw new Error(
      'Il file contiene dati binari o un formato diverso da Markdown',
    );
  }
  return {
    title: file.name.slice(0, -3).slice(0, 240) || 'Documento',
    markdown,
  };
}
export function markdownFilename(title: string) {
  const clean = Array.from(title, (character) =>
    character.charCodeAt(0) < 32 ? '-' : character,
  )
    .join('')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim();
  return `${clean || 'documento'}.md`;
}
export function exportMarkdown(title: string, markdown: string) {
  const url = URL.createObjectURL(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = markdownFilename(title);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
