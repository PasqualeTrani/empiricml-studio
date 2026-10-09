"""Internal artifact paths and fitted iteration metadata."""

import shutil

import numpy as np
from studio.db import DATA_DIR


def remove_artifacts(identifier):
    directory = DATA_DIR / 'artifacts' / identifier
    if directory.exists():
        shutil.rmtree(directory)


def fitted_iterations(model, algorithm):
    if algorithm == 'XGBoost':
        count = model.get_booster().num_boosted_rounds()
    elif algorithm == 'CatBoost':
        count = model.tree_count_
    elif algorithm == 'LightGBM':
        count = model.n_estimators_
    elif algorithm == 'RandomForest':
        count = len(model.estimators_)
    else:
        count = getattr(model, 'n_iter_', None)
        if count is not None:
            count = int(np.asarray(count).max())
    return {
        'fittedIterations': int(count) if count is not None else None,
        'bestIteration': getattr(
            model, 'best_iteration_', getattr(model, 'best_iteration', None)
        ),
    }
