"""Closed expression language for visual calculations and recursive predicates."""

import operator

import polars as pl

BINARY = {
    'add': operator.add,
    'subtract': operator.sub,
    'multiply': operator.mul,
    'divide': operator.truediv,
    'modulo': operator.mod,
    'power': operator.pow,
    'eq': operator.eq,
    'ne': operator.ne,
    'gt': operator.gt,
    'ge': operator.ge,
    'lt': operator.lt,
    'le': operator.le,
    'and': operator.and_,
    'or': operator.or_,
}


def expression(value, depth=0):
    if depth > 20 or not isinstance(value, dict):
        raise ValueError('expression: invalid or too deeply nested')
    if set(value) == {'column'}:
        if not isinstance(value['column'], str) or not value['column']:
            raise ValueError('expression.column: select a column')
        return pl.col(value['column'])
    if set(value) == {'literal'}:
        return pl.lit(value['literal'])
    if set(value) != {'op', 'args'} or not isinstance(value['args'], list):
        raise ValueError('expression: select a column, literal or operation')
    return operation(value, depth)


def operation(value, depth):
    op = value['op']
    args = [expression(arg, depth + 1) for arg in value['args']]
    if op in BINARY and len(args) == 2:
        return BINARY[op](*args)
    if op == 'not' and len(args) == 1:
        return ~args[0]
    if op == 'is_null' and len(args) == 1:
        return args[0].is_null()
    if op == 'between' and len(args) == 3:
        return args[0].is_between(args[1], args[2])
    return conditional_operation(value, args)


def conditional_operation(value, args):
    op = value['op']
    if op == 'in' and len(args) == 2:
        return args[0].is_in(args[1])
    if op == 'when' and len(args) == 3:
        return pl.when(args[0]).then(args[1]).otherwise(args[2])
    if op == 'coalesce' and args:
        return pl.coalesce(args)
    if op == 'round' and len(args) == 2:
        return args[0].round(int(value['args'][1]['literal']))
    raise ValueError(f'expression: invalid operation or argument count: {op}')
