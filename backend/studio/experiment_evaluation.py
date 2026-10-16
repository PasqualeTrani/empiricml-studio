"""Complete CV and optional external evaluation before publishing a checkpoint."""

from empml.comparison import relative_performance
from studio.analyses import evaluate_test
from studio.experiments import train
from studio.metrics import MINIMIZE
from studio.serialization import json_safe


def test_scores(evaluation, dataset_id):
    return json_safe(
        {
            'datasetId': dataset_id,
            'metrics': [
                {
                    'name': metric['name'],
                    'testScore': metric['test'],
                    'cvOverfittingPercent': relative_performance(
                        metric['name'] in MINIMIZE, metric['test'], metric['cv']
                    ),
                }
                for metric in evaluation['metrics']
            ],
        }
    )


def train_experiment(dataset, lab, job, test_dataset):
    result, identifier, lab_values = train(
        dataset, lab, job['configuration'], job['id']
    )
    result['testEvaluation'] = None
    if test_dataset is not None:
        cv_row = next(
            row
            for row in lab_values['results']['rows']
            if row['experiment_id'] == identifier
        )
        evaluation = evaluate_test(dataset, test_dataset, lab, {**job, 'cvRow': cv_row})
        result['testEvaluation'] = test_scores(evaluation, test_dataset['id'])
    return result, identifier, lab_values
