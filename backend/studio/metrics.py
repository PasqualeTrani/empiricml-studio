"""Native metrics with only probability-to-class input adaptation."""

import polars as pl
from empml import metrics
from empml.base import Metric

REGRESSION = {'MSE', 'RMSE', 'MAE', 'MSLE', 'RMSLE', 'MAPE', 'WMAE'}
CLASS_METRICS = {
    'Accuracy',
    'Precision',
    'Recall',
    'F1Score',
    'Specificity',
    'BalancedAccuracy',
}
CLASSIFICATION = CLASS_METRICS | {'ROCAUC'}
MINIMIZE = REGRESSION
METRIC_CATALOG = [
    {
        'name': name,
        'minimize': name in MINIMIZE,
        'problem': 'regression' if name in REGRESSION else 'binary',
    }
    for name in sorted(REGRESSION | CLASSIFICATION)
]


def score(name, truth, prediction, threshold=0.5):
    frame = pl.DataFrame({'target': truth, 'prediction': prediction})
    return MetricAdapter(name, threshold).compute_metric(
        frame.lazy(), 'target', 'prediction'
    )


class MetricAdapter(Metric):
    def __init__(self, name, threshold=0.5):
        if name not in REGRESSION | CLASSIFICATION:
            raise ValueError(f'Unsupported native metric: {name}')
        self.name = name
        self.threshold = threshold

    def compute_metric(self, lf, target, preds):
        if self.name in CLASS_METRICS:
            lf = lf.with_columns((pl.col(preds) >= self.threshold).cast(pl.Int64))
        return getattr(metrics, self.name)().compute_metric(lf, target, preds)
