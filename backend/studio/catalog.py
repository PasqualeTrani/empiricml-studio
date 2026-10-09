"""Catalog derived from the pinned public EmpiricML constructors."""

import inspect
import re
from dataclasses import dataclass
from typing import get_type_hints

from catboost import CatBoostClassifier, CatBoostRegressor
from empml import transformers
from empml.base import BaseTransformer
from lightgbm import LGBMClassifier, LGBMRegressor
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.neural_network import MLPClassifier, MLPRegressor
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
from studio.model_parameters import parameter_restrictions
from studio.parameter_validation import validate_parameters
from studio.serialization import json_safe
from xgboost import XGBClassifier, XGBRegressor

TRANSFORMERS = {
    name: cls
    for name, cls in vars(transformers).items()
    if inspect.isclass(cls)
    and issubclass(cls, BaseTransformer)
    and cls.__module__ == transformers.__name__
    and not name.startswith('_')
}


@dataclass(frozen=True)
class ModelSpec:
    regression: type | None
    binary: type | None
    early_stopping: bool = False
    preparation: str = ''


MODELS = {
    'LinearRegression': ModelSpec(LinearRegression, None, preparation='scale'),
    'LogisticRegression': ModelSpec(None, LogisticRegression, preparation='scale'),
    'KNN': ModelSpec(KNeighborsRegressor, KNeighborsClassifier, preparation='scale'),
    'SVM': ModelSpec(SVR, SVC, preparation='scale'),
    'RandomForest': ModelSpec(
        RandomForestRegressor, RandomForestClassifier, preparation='impute'
    ),
    'DecisionTree': ModelSpec(
        DecisionTreeRegressor, DecisionTreeClassifier, preparation='impute'
    ),
    'HistGradientBoosting': ModelSpec(
        HistGradientBoostingRegressor, HistGradientBoostingClassifier, True
    ),
    'MLP': ModelSpec(MLPRegressor, MLPClassifier, preparation='scale'),
    'XGBoost': ModelSpec(XGBRegressor, XGBClassifier, True),
    'LightGBM': ModelSpec(LGBMRegressor, LGBMClassifier, True),
    'CatBoost': ModelSpec(CatBoostRegressor, CatBoostClassifier, True),
}

CORE = {
    'LinearRegression': ['fit_intercept', 'positive'],
    'LogisticRegression': [
        'C',
        'l1_ratio',
        'solver',
        'max_iter',
        'class_weight',
        'fit_intercept',
    ],
    'KNN': ['n_neighbors', 'weights', 'metric', 'p'],
    'SVM': ['C', 'kernel', 'gamma'],
    'RandomForest': [
        'n_estimators',
        'criterion',
        'max_depth',
        'min_samples_split',
        'min_samples_leaf',
        'max_features',
        'bootstrap',
        'max_samples',
    ],
    'DecisionTree': [
        'criterion',
        'max_depth',
        'min_samples_split',
        'min_samples_leaf',
        'max_features',
        'ccp_alpha',
    ],
    'HistGradientBoosting': [
        'learning_rate',
        'max_iter',
        'max_leaf_nodes',
        'max_depth',
        'min_samples_leaf',
        'l2_regularization',
        'max_features',
    ],
    'MLP': [
        'hidden_layer_sizes',
        'activation',
        'solver',
        'alpha',
        'learning_rate_init',
        'batch_size',
        'max_iter',
    ],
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
    if problem not in {'regression', 'binary'} or algorithm not in MODELS:
        raise ValueError(f'Unknown model/problem: {algorithm}/{problem}')
    cls = getattr(MODELS[algorithm], problem)
    if cls is None:
        raise ValueError(f'{algorithm} is unavailable for {problem}')
    return cls


def core_parameters(algorithm, problem):
    core = list(CORE[algorithm])
    if algorithm == 'SVM':
        core.append('epsilon' if problem == 'regression' else 'class_weight')
    if (
        algorithm in {'RandomForest', 'DecisionTree', 'HistGradientBoosting'}
        and problem == 'binary'
    ):
        core.append('class_weight')
    if algorithm == 'HistGradientBoosting' and problem == 'regression':
        core.append('loss')
    return core


def suggested_steps(preparation):
    steps = []
    if preparation:
        steps.append(
            {
                'transformer': 'SimpleImputer',
                'parameters': {'features': [], 'strategy': 'mean'},
            }
        )
    if preparation == 'scale':
        steps.append(
            {
                'transformer': 'StandardScaler',
                'parameters': {'features': [], 'suffix': ''},
            }
        )
    return steps


def model_metadata(problem):
    return {
        name: {
            'earlyStopping': spec.early_stopping,
            'suggestedSteps': suggested_steps(spec.preparation),
        }
        for name, spec in MODELS.items()
        if getattr(spec, problem) is not None
    }


def model_catalog(problem='regression'):
    if problem not in {'regression', 'binary'}:
        raise ValueError('Unknown problem')
    return {name: describe_model(name, problem) for name in model_metadata(problem)}


def describe_model(algorithm, problem):
    cls = model_class(algorithm, problem)
    core = core_parameters(algorithm, problem)
    defaults = cls().get_params()
    by_name = {p['name']: p for p in describe_parameters(cls)}
    restrictions = parameter_restrictions(algorithm, problem)
    names = list(dict.fromkeys([*core, *defaults, *by_name]))
    return [
        {
            'name': name,
            'default': json_safe(
                defaults.get(name, by_name.get(name, {}).get('default'))
            ),
            'required': False,
            'type': by_name.get(name, {}).get('type', 'JSON'),
            'description': by_name.get(name, {}).get('description', name),
            'advanced': name not in core,
            'editable': name not in restrictions,
            'reason': restrictions.get(name),
        }
        for name in names
    ]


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
