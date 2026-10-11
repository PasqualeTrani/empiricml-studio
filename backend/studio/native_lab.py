"""Lab owns evaluation and both result tables; SQLite publishes checkpoints."""

from uuid import uuid4

import polars as pl
from empml.base import CVGenerator, DataDownloader
from empml.lab import ComparisonCriteria, Lab
from empml.results import MetricColumns, results_schema
from studio.metrics import MINIMIZE, MetricAdapter
from studio.native_artifacts import WorkspaceArtifacts
from studio.serialization import dataframe_table

CHECKPOINT_VERSION = 1


class FrameDownloader(DataDownloader):
    def __init__(self, frame):
        self.frame = frame

    def get_data(self):
        return self.frame.lazy()


class FixedProtocol(CVGenerator):
    def __init__(self, indexes):
        self.indexes = indexes

    def split(self, lf, row_id):
        return self.indexes


class WorkspaceLab(Lab):
    checkpoint_version = CHECKPOINT_VERSION

    def __init__(self, **kwargs):
        self.experiment_ids = {}
        super().__init__(**kwargs)

    @property
    def _artifacts(self):
        return WorkspaceArtifacts(self.name, self.experiment_ids)


def metric_columns(lab):
    return MetricColumns(len(lab['metrics']), len(lab['metrics']) > 1)


def empty_results(lab):
    return dataframe_table(results_schema(metric_columns(lab)))


def restore_lab(lab):
    native = WorkspaceArtifacts(lab['id'], {}).load_checkpoint(lab['checkpoint'])
    if native.checkpoint_version != CHECKPOINT_VERSION:
        raise ValueError('Unsupported laboratory checkpoint version')
    return native


def create_lab(frame, lab, indexes, lab_class=WorkspaceLab):
    criteria = {'n_folds_threshold': lab['allowedWorseFolds']}
    if lab['comparisonMode'] == 'threshold':
        criteria['pct_threshold'] = lab['thresholdPercent']
    else:
        criteria.update(alpha=lab['alpha'], n_iters=lab['permutations'])
    metrics = [MetricAdapter(name) for name in lab['metrics']]
    return lab_class(
        train_downloader=FrameDownloader(frame),
        metric=metrics[0] if len(metrics) == 1 else metrics,
        minimize=[name in MINIMIZE for name in lab['metrics']],
        cv_generator=FixedProtocol(indexes),
        target=lab['targetVariable'],
        row_id='__studio_row_id__',
        comparison_criteria=ComparisonCriteria(**criteria),
        name=lab['id'],
    )


def checkpoint_values(native):
    checkpoint = f'v{CHECKPOINT_VERSION}-{uuid4().hex}'
    native.save_check_point(checkpoint)
    return {'checkpoint': checkpoint, 'results': dataframe_table(native.results)}


def forget_experiment(lab, experiment):
    native = restore_lab(lab)
    identifier = experiment['nativeExperimentId']
    native.results = native.results.filter(pl.col('experiment_id') != identifier)
    native.results_details = native.results_details.filter(
        pl.col('experiment_id') != identifier
    )
    native.experiment_ids.pop(identifier)
    return checkpoint_values(native)
