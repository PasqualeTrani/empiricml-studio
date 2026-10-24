"""Multi-input joins, explicit-schema pivots and aggregations."""

import polars as pl
from studio.etl_catalog import AGGREGATES
from studio.etl_column_ops import ordered


def join(inputs, params):
    left, right = inputs
    how = params['how']
    if how == 'cross':
        return left.join(right, how='cross', suffix=params['suffix'])
    keys = {
        'left_on': params['leftOn'],
        'right_on': params['rightOn'],
        'suffix': params['suffix'],
    }
    if not params['leftOn'] or len(params['leftOn']) != len(params['rightOn']):
        raise ValueError('leftOn/rightOn: provide matching join keys')
    if how == 'asof':
        if len(params['leftOn']) != 1 or not params['orderBy']:
            raise ValueError(
                'orderBy: as-of requires ordering and one key on each side'
            )
        if params['validate'] != 'm:m':
            validate_asof_cardinality(left, right, params)
        return ordered(left, params).join_asof(
            right.sort(params['rightOn']),
            left_on=params['leftOn'][0],
            right_on=params['rightOn'][0],
            by=params['by'] or None,
            strategy=params['strategy'],
            tolerance=params['tolerance'],
            suffix=params['suffix'],
            coalesce=params['coalesce'],
        )
    return left.join(
        right, how=how, validate=params['validate'], coalesce=params['coalesce'], **keys
    )


def validate_asof_cardinality(left, right, params):
    for side, frame, key in [('left', left, 'leftOn'), ('right', right, 'rightOn')]:
        unique = params['validate'] == '1:1' or params['validate'] == (
            '1:m' if side == 'left' else 'm:1'
        )
        if unique:
            columns = list(dict.fromkeys(params['by'] + params[key]))
            duplicates = (
                frame.group_by(columns)
                .len()
                .filter(pl.col('len') > 1)
                .limit(1)
                .collect()
            )
            if duplicates.height:
                raise ValueError(f'validate: {side} as-of keys must be unique')


def aggregate(frame, params):
    items = params['aggregations']
    if not items:
        raise ValueError('aggregations: add at least one aggregation')
    if any(item['function'] in {'first', 'last'} for item in items):
        frame = ordered(frame, params)
    expressions = []
    for item in items:
        function = item['function']
        if function not in AGGREGATES:
            raise ValueError('aggregations.function: unsupported aggregation')
        expressions.append(
            getattr(pl.col(item['column']), function)().alias(item['alias'])
        )
    return (
        frame.group_by(params['groupBy']).agg(expressions)
        if params['groupBy']
        else frame.select(expressions)
    )


def pivot(frame, params):
    if not params['onValues']:
        raise ValueError('onValues: specify the output pivot values')
    if params['aggregate'] in {'first', 'last'}:
        frame = ordered(frame, params)
    return frame.pivot(
        on=params['on'],
        on_columns=params['onValues'],
        index=params['index'],
        values=params['values'],
        aggregate_function=getattr(pl.element(), params['aggregate'])(),
    )
