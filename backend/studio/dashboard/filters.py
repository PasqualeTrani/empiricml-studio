"""Typed filter expressions with explicit inclusive/exclusive range bounds."""

from datetime import datetime

import polars as pl


def range_condition(column, dtype, rule):
    values = rule['values']
    if len(values) != 2 or dtype == pl.Boolean:
        raise ValueError('Range filters require two bounds')
    bounds = typed_values(values, dtype).to_list()
    condition = pl.lit(True)
    if bounds[0] is not None:
        condition &= column >= bounds[0]
    if bounds[1] is not None:
        condition &= (
            column <= bounds[1]
            if rule.get('upperInclusive', True)
            else column < bounds[1]
        )
    return condition


def condition(column, dtype, rule):
    op, values = rule['op'], rule['values']
    if op == 'contains':
        if dtype != pl.String or len(values) != 1 or not isinstance(values[0], str):
            raise ValueError('Text filters require a text column and one text value')
        return column.str.contains(values[0], literal=True)
    if op == 'range':
        return range_condition(column, dtype, rule)
    if op == 'in':
        candidates = typed_values(values, dtype)
        return column.is_in(candidates.implode(), nulls_equal=True)
    return column.is_null() if op == 'missing' else column.is_not_null()


def filtered(frame, filters):
    schema = frame.collect_schema()
    for rule in filters:
        name = rule['column']
        if name not in schema:
            raise ValueError(f'Filter column unavailable: {name}')
        frame = frame.filter(condition(pl.col(name), schema[name], rule))
    return frame


def typed_values(values, dtype):
    series = pl.Series(values)
    if series.dtype == pl.String and dtype == pl.Date:
        return series.str.to_date(strict=True)
    if series.dtype == pl.String and isinstance(dtype, pl.Datetime):
        parsed = [
            datetime.fromisoformat(value) if value is not None else None
            for value in values
        ]
        return pl.Series(parsed).cast(dtype, strict=True)
    if series.dtype == pl.String and dtype == pl.Time:
        return series.str.to_time(strict=True)
    return series.cast(dtype, strict=True)
