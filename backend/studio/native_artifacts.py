"""Native artifact contract with UUID paths and atomic versioned checkpoints."""

import os
import pickle
from pathlib import Path

import polars as pl
from empml.artifacts import LabArtifacts
from studio.db import DATA_DIR


class WorkspaceArtifacts(LabArtifacts):
    def __init__(self, lab_id, experiment_ids):
        super().__init__(lab_id)
        object.__setattr__(self, 'experiment_ids', experiment_ids)

    @property
    def root(self):
        return DATA_DIR / 'artifacts' / self.lab_name

    def create_directories(self):
        (self.root / 'checkpoints').mkdir(parents=True, exist_ok=True)

    def experiment_directory(self, experiment_id):
        directory = self.root / self.experiment_ids[experiment_id]
        directory.mkdir(parents=True, exist_ok=True)
        return directory

    def _pipeline_path(self, experiment_id):
        return self.experiment_directory(experiment_id) / 'pipeline.pkl'

    def _checkpoint_path(self, check_point_name):
        return self.root / 'checkpoints' / f'{check_point_name}.pkl'

    def save_predictions(self, predictions, experiment_id):
        predictions.write_parquet(
            self.experiment_directory(experiment_id) / 'predictions.parquet',
            compression='zstd',
        )

    def load_predictions(self, experiment_id):
        return pl.read_parquet(
            self.experiment_directory(experiment_id) / 'predictions.parquet'
        ).rename({'preds': f'preds_{experiment_id}'})

    def save_checkpoint(self, lab, check_point_name):
        destination = Path(self._checkpoint_path(check_point_name))
        temporary = destination.with_suffix('.tmp')
        with temporary.open('wb') as file:
            pickle.dump(lab, file)
            file.flush()
            os.fsync(file.fileno())
        temporary.replace(destination)
        descriptor = os.open(destination.parent, os.O_RDONLY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
