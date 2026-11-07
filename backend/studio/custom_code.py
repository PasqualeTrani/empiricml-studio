"""Static custom function contracts; execution is allowed only inside the ETL runner."""

import ast
import json
import keyword
import os
import subprocess
import sys

MAX_CODE_BYTES = 64 * 1024


class CodeError(ValueError):
    def __init__(self, message, line=1, column=1):
        super().__init__(message)
        self.line, self.column = line, column


def parse_function(code):
    if not isinstance(code, str) or len(code.encode('utf-8')) > MAX_CODE_BYTES:
        raise CodeError('Code exceeds 64 KiB')
    try:
        tree = ast.parse(code)
        compile(tree, '<custom_function>', 'exec')
    except SyntaxError as error:
        raise CodeError(error.msg, error.lineno or 1, error.offset or 1) from None
    if len(tree.body) != 1 or not isinstance(tree.body[0], ast.FunctionDef):
        raise CodeError(
            'Define exactly one synchronous Python function; put imports inside it'
        )
    function = tree.body[0]
    args = function.args
    if any(
        (
            function.decorator_list,
            args.defaults,
            args.kw_defaults,
            args.vararg,
            args.kwarg,
            args.kwonlyargs,
            function.type_params,
        )
    ):
        raise CodeError(
            'Use explicit positional arguments without defaults, decorators or variadics',
            function.lineno,
        )
    return tree, function


def validate_bindings(bindings):
    if not isinstance(bindings, list) or not bindings:
        raise CodeError('Select at least one input')
    edges, arguments = set(), set()
    for binding in bindings:
        if not isinstance(binding, dict) or set(binding) != {'edgeId', 'argument'}:
            raise CodeError('Each input requires edgeId and argument')
        edge, argument = binding['edgeId'], binding['argument']
        if not isinstance(edge, str) or not edge or edge in edges:
            raise CodeError('Input edge identifiers must be distinct nonempty strings')
        validate_argument(argument, arguments)
        edges.add(edge)
        arguments.add(argument)
    return bindings


def validate_argument(argument, used):
    if not isinstance(argument, str) or not argument.isidentifier():
        raise CodeError('Input arguments must be valid Python names')
    if keyword.iskeyword(argument) or argument in used or argument == 'pl':
        raise CodeError(
            'Input arguments must be distinct and not reserved (including pl)'
        )


def validate(code, bindings):
    validate_bindings(bindings)
    tree, function = parse_function(code)
    names = [arg.arg for arg in [*function.args.posonlyargs, *function.args.args]]
    if names != [binding['argument'] for binding in bindings]:
        raise CodeError(
            'Function arguments must match the selected inputs in order',
            function.lineno,
        )
    return tree, function


def parameters(values):
    if set(values) != {'code', 'inputs'}:
        raise CodeError('Custom function requires code and ordered inputs')
    validate(values['code'], values['inputs'])
    return values


def execute(inputs, values):
    if os.environ.get('STUDIO_ETL_ISOLATED') != '1':
        raise ValueError('Custom code requires an isolated ETL container')
    import __future__

    import polars as pl

    tree, function = validate(values['code'], values['inputs'])
    namespace = {'pl': pl}
    # Container isolation, not AST filtering, is the execution trust boundary.
    exec(
        compile(
            tree,
            '<custom_function>',
            'exec',
            flags=__future__.annotations.compiler_flag,
        ),
        namespace,
    )  # noqa: S102
    result = namespace[function.name](*inputs)
    if not isinstance(result, pl.LazyFrame):
        raise ValueError(
            f'Custom function must return a pl.LazyFrame, received {type(result).__name__}'
        )
    return result


def inspect_code(code, bindings, formatting=False):
    request = json.dumps({'code': code, 'inputs': bindings, 'format': formatting})
    try:
        process = subprocess.run(
            [sys.executable, '-m', 'studio.custom_code'],
            input=request,
            text=True,
            capture_output=True,
            timeout=5,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return {
            'error': {
                'message': 'Code operation exceeded 5 seconds',
                'line': 1,
                'column': 1,
            }
        }
    if process.returncode:
        raise ValueError('Code validation process failed')
    return json.loads(process.stdout)


def main():
    body = json.loads(sys.stdin.read())
    try:
        validate(body['code'], body['inputs'])
        code = body['code']
        if body['format']:
            result = subprocess.run(
                [
                    'ruff',
                    'format',
                    '--isolated',
                    '--stdin-filename',
                    'custom_function.py',
                    '-',
                ],
                input=code,
                text=True,
                capture_output=True,
                timeout=4,
                check=False,
            )
            if result.returncode:
                raise CodeError(result.stderr.strip())
            code = result.stdout
        result = {'code': code, 'error': None}
    except (CodeError, subprocess.TimeoutExpired) as error:
        result = {
            'error': {
                'message': str(error),
                'line': getattr(error, 'line', 1),
                'column': getattr(error, 'column', 1),
            }
        }
    print(json.dumps(result))


if __name__ == '__main__':
    main()
