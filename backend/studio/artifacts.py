"""Internal artifact paths and fitted iteration metadata."""

import shutil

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
    else:
        count = model.n_estimators_
    return {
        'fittedIterations': int(count),
        'bestIteration': getattr(
            model, 'best_iteration_', getattr(model, 'best_iteration', None)
        ),
    }
