"""Compare paired persisted predictions using the native permutation test."""

import math

import polars as pl
from empml.comparison import permutation_pvalue, relative_performance
from studio.metrics import CLASS_METRICS, MINIMIZE, MetricAdapter
from studio.native_lab import metric_columns, restore_lab
from studio.validation import ROW_ID


def predictions(native, experiment):
    identifier = experiment['nativeExperimentId']
    return (
        native.retrieve_predictions([identifier])
        .collect()
        .rename({f'preds_{identifier}': 'prediction', 'fold_number': 'fold'})
    )


def compare(reference, candidate, lab):
    native = restore_lab(lab)
    columns = metric_columns(lab)
    a, b = predictions(native, reference), predictions(native, candidate)
    paired = a.rename({'prediction': 'a'}).join(
        b.select(ROW_ID, 'fold', pl.col('prediction').alias('b')),
        on=[ROW_ID, 'fold'],
        validate='1:1',
    )
    if paired.height != a.height or paired.height != b.height:
        raise ValueError('Experiments do not have matching evaluation rows')
    results = {}
    for index, metric in enumerate(lab['metrics'], 1):
        column = columns.name('cv_mean_score', index)
        mean_a = native.results.filter(
            pl.col('experiment_id') == reference['nativeExperimentId']
        )[column][0]
        mean_b = native.results.filter(
            pl.col('experiment_id') == candidate['nativeExperimentId']
        )[column][0]
        fold_column = columns.name('validation_score', index)
        values = [
            mean_a,
            mean_b,
            *[
                row[fold_column]
                for experiment in (reference, candidate)
                for row in experiment['result']['details']['rows']
            ],
        ]
        if not all(value is not None and math.isfinite(value) for value in values):
            results[metric] = {
                'improvementPercent': None,
                'worseFolds': None,
                'pValue': None,
                'passed': False,
            }
            continue
        improvement = relative_performance(metric in MINIMIZE, mean_a, mean_b)
        worse = sum(
            (fb[fold_column] > fa[fold_column])
            if metric in MINIMIZE
            else (fb[fold_column] < fa[fold_column])
            for fa, fb in zip(
                reference['result']['details']['rows'],
                candidate['result']['details']['rows'],
                strict=True,
            )
        )
        pvalue = None
        if lab['comparisonMode'] == 'statistical':
            adapter = MetricAdapter(metric)
            test_data = permutation_data(paired, metric, reference, candidate)
            pvalue = permutation_pvalue(
                adapter,
                test_data.lazy(),
                'a',
                'b',
                lab['targetVariable'],
                lab['permutations'],
            )
        passed = (
            improvement is not None
            and math.isfinite(improvement)
            and improvement > 0
            and worse <= lab['allowedWorseFolds']
        )
        passed = passed and (
            pvalue is not None and math.isfinite(pvalue) and pvalue < lab['alpha']
            if lab['comparisonMode'] == 'statistical'
            else improvement >= lab['thresholdPercent']
        )
        results[metric] = {
            'improvementPercent': improvement,
            'worseFolds': worse,
            'pValue': pvalue,
            'passed': bool(passed),
        }
    return {
        'metrics': results,
        'passed': all(item['passed'] for item in results.values()),
    }


def permutation_data(paired, metric, reference, candidate):
    if metric not in CLASS_METRICS:
        return paired
    return paired.with_columns(
        (pl.col('a') >= reference['configuration']['classificationThreshold']).cast(
            pl.Float64
        ),
        (pl.col('b') >= candidate['configuration']['classificationThreshold']).cast(
            pl.Float64
        ),
    )
