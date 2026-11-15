"""Load explicitly selected immutable Dataset versions from this project's mount."""

import json
import os
from pathlib import Path

import polars as pl


def dataset_paths(dataset_id, version_id):
    manifest = json.loads(
        (Path(os.environ['STUDIO_RUNTIME']) / 'datasets.json').read_text()
    )
    dataset = next((item for item in manifest if item['id'] == dataset_id), None)
    if dataset is None:
        raise ValueError('Dataset is missing or belongs to another project')
    version = next(
        (item for item in dataset['versions'] if item['id'] == version_id), None
    )
    if version is None:
        raise ValueError(
            'Dataset version is missing or not ready; restart the kernel to refresh available versions'
        )
    root = Path('/datasets').resolve()
    paths = [root / value for value in version.get('paths', [version.get('path')])]
    for path in paths:
        if (
            path.is_symlink()
            or not path.resolve().is_relative_to(root)
            or not path.is_file()
        ):
            raise ValueError('Dataset snapshot is no longer available')
    return paths


def dataset_path(dataset_id, version_id):
    paths = dataset_paths(dataset_id, version_id)
    if len(paths) != 1:
        raise ValueError(
            'This snapshot has multiple partitions; use scan_dataset or load_dataset'
        )
    return paths[0]


def load_dataset(dataset_id, version_id, format='polars'):
    """Load a Polars DataFrame, or select format='pandas' explicitly."""
    frame = scan_dataset(dataset_id, version_id).collect()
    if format == 'pandas':
        return frame.to_pandas()
    if format != 'polars':
        raise ValueError("Choose format='polars' or format='pandas'")
    return frame


def scan_dataset(dataset_id, version_id) -> pl.LazyFrame:
    """Read the explicit immutable manifest, in order, without coercion."""
    paths = dataset_paths(dataset_id, version_id)
    frames = [pl.scan_parquet(path) for path in paths]
    schema = frames[0].collect_schema()
    incompatible = [
        str(p) for p, frame in zip(paths, frames) if frame.collect_schema() != schema
    ]
    if incompatible:
        raise ValueError(
            'Incompatible partition schemas: '
            + ', '.join([str(paths[0]), *incompatible])
        )
    return pl.concat(frames, how='vertical')
