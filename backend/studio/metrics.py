"""Explicit probability/class routing, also usable by native permutation tests."""

import numpy as np
from empml.base import Metric
from sklearn import metrics as sk

REGRESSION = {'RMSE', 'MAE', 'R2'}
CLASS_METRICS = {
    'F1-Score',
    'Accuracy',
    'Balanced Accuracy',
    'Precision',
    'Recall',
    'MCC',
}
MINIMIZE = {'RMSE', 'MAE', 'Brier Score', 'Log-Loss'}
CLASSIFICATION = {
    'ROC-AUC',
    'F1-Score',
    'Brier Score',
    'Accuracy',
    'Balanced Accuracy',
    'Log-Loss',
    'Precision',
    'Recall',
    'MCC',
}


def score(name, truth, prediction, threshold=0.5):
    classes = np.asarray(prediction) >= threshold
    functions = {
        'RMSE': sk.root_mean_squared_error,
        'MAE': sk.mean_absolute_error,
        'R2': sk.r2_score,
        'ROC-AUC': sk.roc_auc_score,
        'Brier Score': sk.brier_score_loss,
    }
    class_functions = {
        'F1-Score': sk.f1_score,
        'Accuracy': sk.accuracy_score,
        'Balanced Accuracy': sk.balanced_accuracy_score,
        'Precision': sk.precision_score,
        'Recall': sk.recall_score,
        'MCC': sk.matthews_corrcoef,
    }
    if name == 'Log-Loss':
        value = sk.log_loss(truth, prediction, labels=[0, 1])
    elif name in class_functions:
        kwargs = (
            {'zero_division': 0} if name in {'F1-Score', 'Precision', 'Recall'} else {}
        )
        value = class_functions[name](truth, classes, **kwargs)
    else:
        value = functions[name](truth, prediction)
    if not np.isfinite(value):
        raise ValueError(f'Metric {name} is undefined for this partition')
    return float(value)


class MetricAdapter(Metric):
    def __init__(self, name, threshold=0.5):
        self.name = name
        self.threshold = threshold

    def compute_metric(self, lf, target, preds):
        frame = lf.select(target, preds).collect()
        return score(
            self.name, frame[target].to_numpy(), frame[preds].to_numpy(), self.threshold
        )
