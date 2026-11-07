"""Compile the approved visual operation catalog into Polars LazyFrames."""

import polars as pl
from studio.etl_catalog import TYPES, parameters
from studio.etl_column_ops import date_column, fill, ordered, text_column, window
from studio.etl_expressions import expression
from studio.etl_relational import aggregate, join, pivot


def transform(operation, inputs, values):
    params = parameters(operation, values)
    if operation == 'custom_function':
        from studio.custom_code import execute

        return execute(inputs, params)
    if operation == 'join':
        return join(inputs, params)
    if operation == 'union':
        return pl.concat(inputs, how=params['mode'])
    frame = inputs[0]
    handlers = {
        'select': lambda: frame.select(params['columns']),
        'drop': lambda: frame.drop(params['columns']),
        'rename': lambda: frame.rename(
            {item['from']: item['to'] for item in params['mapping']}
        ),
        'cast': lambda: cast(frame, params),
        'filter': lambda: frame.filter(expression(params['predicate'])),
        'calculate': lambda: frame.with_columns(
            expression(params['expression']).alias(params['alias'])
        ),
        'drop_nulls': lambda: frame.drop_nulls(params['columns'] or None),
        'fill': lambda: fill(frame, params),
        'text': lambda: frame.with_columns(text_column(params).alias(params['alias'])),
        'date': lambda: frame.with_columns(date_column(params).alias(params['alias'])),
        'sort': lambda: frame.sort(
            params['columns'],
            descending=params['descending'],
            nulls_last=params['nullsLast'],
            maintain_order=True,
        ),
        'slice': lambda: ordered(frame, params).slice(
            params['offset'], params['length']
        ),
        'unique': lambda: ordered(frame, params).unique(
            subset=params['columns'], keep=params['keep'], maintain_order=True
        ),
        'aggregate': lambda: aggregate(frame, params),
        'pivot': lambda: pivot(frame, params),
        'unpivot': lambda: frame.unpivot(
            on=params['columns'],
            index=params['index'],
            variable_name=params['variableName'],
            value_name=params['valueName'],
        ),
        'explode': lambda: frame.explode(params['columns']),
        'window': lambda: window(frame, params),
    }
    if operation not in handlers:
        raise ValueError('operation: unsupported transformation')
    return handlers[operation]()


def cast(frame, params):
    dtype = {name: getattr(pl, name) for name in TYPES}[params['dtype']]
    expressions = []
    schema = frame.collect_schema()
    for column in params['columns']:
        value = pl.col(column)
        if schema[column] == pl.String and params['dtype'] == 'Boolean':
            value = value.str.to_lowercase().replace_strict(
                {'true': True, 'false': False, '1': True, '0': False},
                return_dtype=pl.Boolean,
            )
        elif schema[column] == pl.String and params['dtype'] in {
            'Date',
            'Datetime',
            'Time',
        }:
            value = value.str.strptime(dtype)
        else:
            value = value.cast(dtype, strict=True)
        expressions.append(value)
    return frame.with_columns(expressions)
