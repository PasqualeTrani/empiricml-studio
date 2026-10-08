"""Validate the public constructor types and tabular constraints before enqueueing."""

import inspect
from typing import get_type_hints

from pydantic import TypeAdapter


def validate_parameters(cls, parameters):
    signature = inspect.signature(cls)
    try:
        signature.bind(**parameters)
    except TypeError as error:
        raise ValueError(str(error)) from error
    hints = get_type_hints(cls.__init__)
    for name, value in parameters.items():
        if name in hints:
            parameters[name] = TypeAdapter(hints[name]).validate_python(
                value, strict=False
            )
    for name in (
        'num_bins',
        'num_clusters',
        'n_components',
        'lag_min',
        'lag_max',
        'lag_step',
    ):
        if name in parameters and parameters[name] < 1:
            raise ValueError(f'{name} must be positive')
    if parameters.get('lag_max', 1) < parameters.get('lag_min', 1):
        raise ValueError('lag_max must be greater than or equal to lag_min')
