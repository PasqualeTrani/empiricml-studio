"""Confine external source browsing and reads to the read-only mount."""

import os
from pathlib import Path


def source_root():
    return Path(os.environ.get('STUDIO_SOURCE_ROOT', '/sources')).resolve()


def confined_path(relative, base=None):
    root = source_root() if base is None else base.resolve()
    path = (root / relative).resolve()
    if Path(relative).is_absolute() or not path.is_relative_to(root):
        raise ValueError('Source path must remain inside the configured directory')
    if not path.exists():
        raise ValueError('Source path does not exist')
    return path


def browse(relative='.'):
    directory = confined_path(relative)
    if not directory.is_dir():
        raise ValueError('Select a directory')
    entries = []
    for child in sorted(directory.iterdir()):
        if child.resolve().is_relative_to(source_root()):
            entries.append(
                {
                    'name': child.name,
                    'path': str(child.relative_to(source_root())),
                    'directory': child.is_dir(),
                }
            )
    return {'path': str(directory.relative_to(source_root())), 'entries': entries}
