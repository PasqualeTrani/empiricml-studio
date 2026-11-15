"""Untrusted module execution; only launched in a dedicated container."""

import contextlib
import inspect
import io
import json
import traceback
from pathlib import Path

import polars as pl


class BoundedLog(io.TextIOBase):
    def __init__(self):
        self.value = ''

    def write(self, value):
        self.value = (self.value + value)[:16000]
        return len(value)


def execute(code):
    namespace = {'__name__': 'datascript', '__file__': '/inputs/script.py'}
    exec(compile(code, '<datascript>', 'exec'), namespace)  # noqa: S102
    function = namespace.get('main')
    if not inspect.isfunction(function) or inspect.iscoroutinefunction(function):
        raise ValueError('Define a synchronous main() function')
    if inspect.signature(function).parameters:
        raise ValueError('main() must accept no arguments')
    result = function()
    if not isinstance(result, pl.DataFrame):
        raise ValueError(
            f'main() must return a polars.DataFrame; received {type(result).__name__}'
        )
    return result


def main():
    from studio_datascript.egress import start

    proxy = start()
    logs = BoundedLog()
    try:
        with contextlib.redirect_stdout(logs), contextlib.redirect_stderr(logs):
            result = execute(Path('/inputs/script.py').read_text())
            result.write_parquet('/result/result.parquet')
        response = {'result': {}, 'logs': logs.value}
    except BaseException:
        response = {'error': traceback.format_exc()[-16000:], 'logs': logs.value}
    Path('/result/result.json').write_text(json.dumps(response))
    proxy.shutdown()
    proxy.server_close()


if __name__ == '__main__':
    main()
