"""A deliberately small expression language; never evaluates Python code."""

import ast
import operator

import polars as pl

AGGREGATIONS = {'count', 'distinct', 'sum', 'mean', 'min', 'max', 'median', 'std'}
BINARY = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul}


def aggregate(column, operation):
    if operation == 'rows':
        return pl.len()
    value = column.drop_nulls()
    if operation == 'distinct':
        return value.n_unique()
    if operation in {'sum', 'min', 'max', 'mean', 'median', 'std'}:
        result = getattr(value, operation)()
        return pl.when(value.count() > 0).then(result).otherwise(None)
    if operation == 'count':
        return value.count()
    raise ValueError('Unknown aggregation')


class Compiler:
    def __init__(self, schema, formulas):
        self.schema = schema
        self.formulas = {formula['name']: formula for formula in formulas}
        if len(self.formulas) != len(formulas) or set(self.formulas) & set(schema):
            raise ValueError('Formula names must be unique and distinct from columns')
        self.active = set()
        self.compiled = {}

    def formula(self, name):
        if name in self.compiled:
            return self.compiled[name]
        if name in self.active:
            raise ValueError('Circular formula dependency')
        if name not in self.formulas:
            raise ValueError(f'Unknown formula: {name}')
        self.active.add(name)
        formula = self.formulas[name]
        try:
            tree = ast.parse(formula['expression'], mode='eval')
            if sum(1 for _ in ast.walk(tree)) > 200:
                raise ValueError('Formula is too complex')
            expression, level = self.node(tree.body)
            if formula['kind'] != level and level != 'literal':
                raise ValueError('Formula mixes row and aggregate expressions')
            self.compiled[name] = (expression, formula['kind'])
            return self.compiled[name]
        except SyntaxError as error:
            raise ValueError('Invalid formula syntax') from error
        finally:
            self.active.remove(name)

    def column(self, name):
        if name in self.formulas:
            return self.formula(name)
        if name not in self.schema:
            raise ValueError(f'Column unavailable: {name}')
        return pl.col(name), 'row'

    def node(self, node):
        if isinstance(node, ast.Constant) and type(node.value) in {int, float}:
            return pl.lit(node.value), 'literal'
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            value, level = self.node(node.operand)
            return (-value if isinstance(node.op, ast.USub) else value), level
        if isinstance(node, ast.BinOp):
            left, a = self.node(node.left)
            right, b = self.node(node.right)
            level = self.level([a, b])
            if isinstance(node.op, ast.Div):
                return pl.when(right != 0).then(left / right).otherwise(None), level
            if type(node.op) in BINARY:
                return BINARY[type(node.op)](left, right), level
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and not node.keywords
        ):
            return self.call(node.func.id, node.args)
        raise ValueError('Unsupported formula expression')

    @staticmethod
    def level(levels):
        kinds = set(levels) - {'literal'}
        if len(kinds) > 1:
            raise ValueError('Cannot mix row values and aggregates')
        return next(iter(kinds), 'literal')

    def call(self, name, args):
        if (
            name in {'col', 'ref'}
            and len(args) == 1
            and isinstance(args[0], ast.Constant)
            and isinstance(args[0].value, str)
        ):
            return (
                self.column(args[0].value)
                if name == 'col'
                else self.formula(args[0].value)
            )
        if name == 'rows' and not args:
            return pl.len(), 'aggregate'
        if name in AGGREGATIONS and len(args) == 1:
            value, level = self.node(args[0])
            if level != 'row':
                raise ValueError('Aggregation requires row values')
            return aggregate(value, name), 'aggregate'
        if name in {'abs', 'round', 'sqrt', 'log'} and len(args) == 1:
            value, level = self.node(args[0])
            return getattr(value, name)(), level
        if name == 'coalesce' and len(args) == 2:
            values = [self.node(arg) for arg in args]
            return pl.coalesce([v[0] for v in values]), self.level(
                [v[1] for v in values]
            )
        raise ValueError(f'Unsupported function: {name}')
