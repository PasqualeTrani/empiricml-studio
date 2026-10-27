"""Validate Markdown as UTF-8 text without requiring Markdown-specific syntax."""

import re

from studio.knowledge_schemas import DocumentInput

MAX_MARKDOWN_BYTES = 2_000_000
INCOMPATIBLE_FORMAT = re.compile(
    r'^(?:%PDF-|\{\\rtf|PK\x03\x04|GIF8[79]a|\x89PNG|\x7fELF|MZ|SQLite format 3|<\?xml|<!doctype html|<html\b|<svg\b)',
    re.IGNORECASE,
)


def markdown_document(filename, content):
    if not filename or not filename.lower().endswith('.md'):
        raise ValueError('Seleziona un file .md')
    if len(content) > MAX_MARKDOWN_BYTES:
        raise ValueError('Il documento supera 2 MB')
    try:
        markdown = content.decode('utf-8')
    except UnicodeDecodeError as error:
        raise ValueError('Il documento deve contenere testo UTF-8 valido') from error
    if any(
        (ord(char) < 32 and char not in '\t\n\r') or 127 <= ord(char) <= 159
        for char in markdown
    ) or INCOMPATIBLE_FORMAT.match(markdown.lstrip('\ufeff \t\r\n')):
        raise ValueError(
            'Il file contiene dati binari o un formato diverso da Markdown'
        )
    return DocumentInput(title=filename[:-3][:240] or 'Documento', markdown=markdown)
