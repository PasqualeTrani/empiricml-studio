"""Catalog derived from the pinned public EmpiricML constructors."""

import inspect
import re
from typing import get_type_hints

from empml import transformers
from empml.base import BaseTransformer
from studio.parameter_validation import validate_parameters
from studio.serialization import json_safe

TRANSFORMERS = {
    name: cls
    for name, cls in vars(transformers).items()
    if inspect.isclass(cls)
    and issubclass(cls, BaseTransformer)
    and cls.__module__ == transformers.__name__
    and not name.startswith('_')
}

CORE = {
    'XGBoost': [
        'n_estimators',
        'learning_rate',
        'max_depth',
        'min_child_weight',
        'subsample',
        'colsample_bytree',
        'reg_lambda',
        'reg_alpha',
    ],
    'LightGBM': [
        'n_estimators',
        'learning_rate',
        'num_leaves',
        'min_child_samples',
        'subsample',
        'subsample_freq',
        'colsample_bytree',
        'reg_lambda',
        'reg_alpha',
    ],
    'CatBoost': [
        'iterations',
        'learning_rate',
        'depth',
        'l2_leaf_reg',
        'random_strength',
    ],
}


def parameter_description(doc, name):
    match = re.search(
        rf'\n\s*{re.escape(name)}\s*:[^\n]*\n(.*?)(?=\n\s*\w+\s*:|\n\s*\n|\Z)',
        doc,
        re.S,
    )
    return ' '.join(match.group(1).split()) if match else name.replace('_', ' ')


def describe_parameters(cls):
    hints = get_type_hints(cls.__init__)
    doc = (inspect.getdoc(cls) or '') + '\n' + (inspect.getdoc(cls.__init__) or '')
    result = []
    for name, param in inspect.signature(cls).parameters.items():
        if param.kind in (param.VAR_KEYWORD, param.VAR_POSITIONAL):
            continue
        required = param.default is inspect.Parameter.empty
        result.append(
            {
                'name': name,
                'type': str(hints.get(name, 'JSON')),
                'required': required,
                'default': None if required else param.default,
                'description': parameter_description(doc, name),
                'constraints': parameter_constraints(name, hints.get(name)),
            }
        )
    return result


def transformer_catalog():
    return [
        {
            'name': name,
            'description': inspect.getdoc(cls) or '',
            'parameters': describe_parameters(cls),
        }
        for name, cls in TRANSFORMERS.items()
    ]


def build_transformer(step):
    if step['transformer'] not in TRANSFORMERS:
        raise ValueError(f'Unknown transformer: {step["transformer"]}')
    cls = TRANSFORMERS[step['transformer']]
    validate_parameters(cls, step['parameters'])
    return cls(**step['parameters'])


def model_class(algorithm, problem):
    from catboost import CatBoostClassifier, CatBoostRegressor
    from lightgbm import LGBMClassifier, LGBMRegressor
    from xgboost import XGBClassifier, XGBRegressor

    models = {
        'XGBoost': (XGBRegressor, XGBClassifier),
        'LightGBM': (LGBMRegressor, LGBMClassifier),
        'CatBoost': (CatBoostRegressor, CatBoostClassifier),
    }
    return models[algorithm][problem == 'binary']


def model_catalog(problem='regression'):
    if problem not in {'regression', 'binary'}:
        raise ValueError('Unknown problem')
    result = {}
    for algorithm, core in CORE.items():
        cls = model_class(algorithm, problem)
        defaults = cls().get_params()
        parameters = describe_parameters(cls)
        by_name = {p['name']: p for p in parameters}
        names = list(dict.fromkeys([*core, *defaults, *by_name]))
        result[algorithm] = [
            {
                'name': n,
                'default': json_safe(defaults.get(n)),
                'required': False,
                'type': by_name.get(n, {}).get('type', 'JSON'),
                'description': by_name.get(n, {}).get('description', n),
                'advanced': n not in core,
            }
            for n in names
            if n
            not in {
                'callbacks',
                'task_type',
                'device',
                'devices',
                'gpu_id',
                'custom_metric',
                'custom_loss',
            }
        ]
    return result


def parameter_constraints(name, hint):
    from typing import Literal, get_args, get_origin

    constraints = {}
    if get_origin(hint) is Literal:
        constraints['choices'] = list(get_args(hint))
    if name in {
        'num_bins',
        'num_clusters',
        'n_components',
        'lag_min',
        'lag_max',
        'lag_step',
    }:
        constraints['minimum'] = 1
    return constraints
