"""Query dispatch over trusted immutable Parquet snapshots."""

import polars as pl
from studio.dashboard.aggregates import grouped, kpi
from studio.dashboard.distributions import correlation, distribution, scatter
from studio.dashboard.filters import filtered
from studio.dashboard.formulas import Compiler, aggregate
from studio.dashboard.tables import table

DECORATIONS = {'text', 'image', 'separator', 'filter'}


def prepared(path, formulas):
    frame = pl.scan_parquet(path)
    compiler = Compiler(frame.collect_schema(), formulas)
    for name, formula in compiler.formulas.items():
        expression, _ = compiler.formula(name)
        # Validate even unused formulas, without materializing rows.
        frame.select(expression).collect_schema()
        if formula['kind'] == 'row':
            frame = frame.with_columns(expression.alias(name))
    return frame, compiler


def measures(query, compiler):
    if not query['measures']:
        raise ValueError('Configure at least one measure')
    result = []
    for index, measure in enumerate(query['measures']):
        name, operation = measure['column'], measure['aggregation']
        if name in compiler.formulas and compiler.formulas[name]['kind'] == 'aggregate':
            expression, _ = compiler.formula(name)
        elif operation == 'rows':
            expression = pl.len()
        else:
            expression, _ = compiler.column(name)
            if operation not in {'count', 'distinct'}:
                dtype = (
                    pl.LazyFrame(schema=compiler.schema)
                    .select(expression)
                    .collect_schema()
                    .dtypes()[0]
                )
                if not dtype.is_numeric():
                    raise ValueError(f'Measure requires a numeric column: {name}')
            expression = aggregate(expression, operation)
        result.append(expression.alias(f'value:{index}'))
    return result


def execute(frame, compiler, item):
    kind, query = item['kind'], item['query']
    validate_shape(kind, query)
    readers = {'table': table, 'scatter': scatter, 'correlation': correlation}
    if kind in readers:
        return readers[kind](frame, query)
    if kind in {'histogram', 'box'}:
        return distribution(frame, kind, query)
    expressions = measures(query, compiler)
    if kind == 'kpi':
        return kpi(frame, query, expressions)
    return grouped(frame, item, expressions)


def run_item(frame, compiler, item, context):
    selected = filtered(frame, context['filters'])
    if context['validate']:
        execute(selected, compiler, item)
        return {'valid': True}
    if context['detail']:
        return table(
            selected,
            {**item['query'], 'columns': [], 'sort': '', 'offset': context['offset']},
        )
    return execute(selected, compiler, item)


def validate_shape(kind, query):
    if kind in {'pie', 'donut', 'heatmap', 'kpi'} and len(query['measures']) != 1:
        raise ValueError('This visualization requires exactly one measure')
    dimension_counts = {'pie': 1, 'donut': 1, 'heatmap': 2}
    if kind in dimension_counts and len(query['dimensions']) != dimension_counts[kind]:
        raise ValueError(
            f'This visualization requires {dimension_counts[kind]} dimensions'
        )
