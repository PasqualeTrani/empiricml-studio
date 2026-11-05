"""Load explicitly selected immutable Dataset versions from this project's mount."""

import json
import os
from pathlib import Path


def dataset_path(dataset_id, version_id):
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
    path = root / version['path']
    if (
        path.is_symlink()
        or not path.resolve().is_relative_to(root)
        or not path.is_file()
    ):
        raise ValueError('Dataset version is no longer available')
    return path


def load_dataset(dataset_id, version_id, format='polars'):
    """Load a Polars DataFrame, or select format='pandas' explicitly."""
    path = dataset_path(dataset_id, version_id)
    if format == 'pandas':
        import pandas as pd

        return pd.read_parquet(path)
    if format != 'polars':
        raise ValueError("Choose format='polars' or format='pandas'")
    import polars as pl

    return pl.read_parquet(path)


def scan_dataset(dataset_id, version_id):
    """Return a Polars LazyFrame without collecting the Dataset."""
    import polars as pl

    return pl.scan_parquet(dataset_path(dataset_id, version_id))
