"""Compare paired persisted predictions using the native permutation test."""

import polars as pl
from empml.comparison import permutation_pvalue, relative_performance
from studio.db import DATA_DIR
from studio.metrics import CLASS_METRICS, MINIMIZE, MetricAdapter
from studio.validation import ROW_ID


def predictions(identifier):
    files = sorted((DATA_DIR / 'artifacts' / identifier).glob('fold-*.parquet'))
    return pl.concat([pl.read_parquet(path) for path in files])


def compare(reference, candidate, lab):
    a, b = predictions(reference['id']), predictions(candidate['id'])
    paired = a.rename({'prediction': 'a'}).join(
        b.select(ROW_ID, 'fold', pl.col('prediction').alias('b')),
        on=[ROW_ID, 'fold'],
        validate='1:1',
    )
    if paired.height != a.height or paired.height != b.height:
        raise ValueError('Experiments do not have matching evaluation rows')
    results = {}
    for metric in lab['metrics']:
        mean_a = reference['result']['summary'][metric]['mean']
        mean_b = candidate['result']['summary'][metric]['mean']
        improvement = relative_performance(metric in MINIMIZE, mean_a, mean_b)
        worse = sum(
            (fb['metrics'][metric] > fa['metrics'][metric])
            if metric in MINIMIZE
            else (fb['metrics'][metric] < fa['metrics'][metric])
            for fa, fb in zip(
                reference['result']['folds'], candidate['result']['folds'], strict=True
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
            and improvement > 0
            and worse <= lab['allowedWorseFolds']
        )
        passed = passed and (
            pvalue < lab['alpha']
            if pvalue is not None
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
