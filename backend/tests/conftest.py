"""Isolated writable source mount for API fixtures; production mounts stay read-only."""

import pytest


@pytest.fixture(autouse=True)
def source_mount(tmp_path, monkeypatch):
    root = tmp_path / 'sources'
    root.mkdir()
    monkeypatch.setenv('STUDIO_SOURCE_ROOT', str(root))
