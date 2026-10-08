"""The immutable protocol and requested configuration for one fold."""

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class FoldContext:
    configuration: dict
    laboratory: dict
    fold: int
    artifact_directory: Path | None = None
