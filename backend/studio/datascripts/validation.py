"""Inspect modules without importing or executing user code."""

import ast

from studio.custom_code import MAX_CODE_BYTES, CodeError


def validate(code):
    if len(code.encode('utf-8')) > MAX_CODE_BYTES:
        raise CodeError('Code exceeds 64 KiB')
    try:
        tree = ast.parse(code)
        compile(tree, '<datascript>', 'exec')
    except (SyntaxError, ValueError) as error:
        raise CodeError(
            str(error), getattr(error, 'lineno', 1), getattr(error, 'offset', 1)
        ) from None
    functions = [
        node
        for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and node.name == 'main'
    ]
    if len(functions) != 1:
        raise CodeError('Define exactly one synchronous main() function')
    function = functions[0]
    args = function.args
    if isinstance(function, ast.AsyncFunctionDef) or any(
        (args.posonlyargs, args.args, args.kwonlyargs, args.vararg, args.kwarg)
    ):
        raise CodeError(
            'main() must be synchronous and accept no arguments', function.lineno
        )


def inspect_code(code):
    try:
        validate(code)
        return {'error': None}
    except CodeError as error:
        return {
            'error': {'message': str(error), 'line': error.line, 'column': error.column}
        }
