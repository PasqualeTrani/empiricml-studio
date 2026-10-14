"""Keep native baseline recipes while enforcing Studio execution controls."""

from importlib.metadata import version

from empml.baselines import baseline_pipelines
from sklearn.pipeline import Pipeline
from studio.catalog import MODELS, model_class
from studio.model_parameters import execution_parameters
from studio.serialization import json_safe


def final_estimator(model):
    return model.steps[-1][1] if isinstance(model, Pipeline) else model


def native_baselines(problem):
    if problem not in {'binary', 'regression'}:
        raise ValueError('Unknown problem')
    pipelines = baseline_pipelines(
        'classification' if problem == 'binary' else 'regression', 'features', 'target'
    )
    return {pipe.name: pipe.steps[-1][1].estimator for pipe in pipelines}


def preprocessing(model):
    if not isinstance(model, Pipeline):
        return []
    return [
        {'name': type(step).__name__, 'parameters': json_safe(step.get_params())}
        for _, step in model.steps[:-1]
    ]


def baseline_catalog(problem):
    models = {
        model_class(name, problem): name
        for name, spec in MODELS.items()
        if getattr(spec, problem) is not None
    }
    return [
        {
            'id': name,
            'modelAlgorithm': models[type(final_estimator(model))],
            'preprocessing': preprocessing(model),
            'parameters': json_safe(final_estimator(model).get_params()),
            'version': version('empiricml'),
        }
        for name, model in native_baselines(problem).items()
    ]


def create_baseline(config, lab):
    preset = config['baselinePreset']
    model = native_baselines(lab['problem'])[preset['id']]
    estimator = final_estimator(model)
    estimator.set_params(
        **execution_parameters(
            config['modelAlgorithm'],
            estimator.get_params(),
            {**config, 'earlyStopping': False},
            lab['problem'],
        )
    )
    return model


def fitted_metadata(model, algorithm):
    from studio.artifacts import fitted_iterations

    estimator = final_estimator(model)
    effective = (
        estimator.get_all_params()
        if algorithm == 'CatBoost'
        else estimator.get_params()
    )
    return {
        'effectiveParameters': json_safe(effective),
        'preprocessing': preprocessing(model),
        **fitted_iterations(estimator, algorithm),
    }
