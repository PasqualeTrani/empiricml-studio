"""Single supervised spawn worker with a byte-bounded result LRU."""

import asyncio
import json
import multiprocessing
import os
import time
from collections import OrderedDict
from contextlib import asynccontextmanager

CACHE_BYTES = 128 * 1024 * 1024


class ResultCache:
    def __init__(self, limit=CACHE_BYTES):
        self.limit = limit
        self.size = 0
        self.entries = OrderedDict()

    def get(self, key):
        if key not in self.entries:
            return None
        value = self.entries.pop(key)
        self.entries[key] = value
        return value

    def put(self, key, value):
        size = len(value.encode()) + len(key.encode())
        if size > self.limit:
            return
        if key in self.entries:
            old = self.entries.pop(key)
            self.size -= len(old.encode()) + len(key.encode())
        while self.entries and self.size + size > self.limit:
            old_key, old_value = self.entries.popitem(last=False)
            self.size -= len(old_key.encode()) + len(old_value.encode())
        self.entries[key] = value
        self.size += size


class BatchRunner:
    def __init__(self, payload, cache):
        self.payload, self.cache = payload, cache
        self.definition = payload['definition']
        self.page = next(
            p for p in self.definition['pages'] if p['id'] == payload['pageId']
        )
        self.sources = {}

    def filters(self, item):
        filters = (
            self.definition['filters']
            + self.page['filters']
            + item['filters']
            + self.payload['filters']
        )
        filters += [
            s['filter']
            for s in self.payload['selections']
            if self.payload['detailId'] or s['sourceId'] != item['id']
        ]
        return [f for f in filters if f['datasetId'] == item['datasetId']]

    def item(self, item):
        from studio.dashboard.query import prepared, run_item

        dataset = item['datasetId']
        source = self.payload['sources'][dataset]
        formulas = [f for f in self.definition['formulas'] if f['datasetId'] == dataset]
        context = {
            'version': source['version'],
            'kind': item['kind'],
            'query': item['query'],
            'formulas': formulas,
            'filters': self.filters(item),
            'detail': bool(self.payload['detailId']),
            'offset': self.payload['offset'],
            'validate': self.payload['validateOnly'],
        }
        key = json.dumps(context, sort_keys=True)
        cached = self.cache.get(key)
        if cached is not None:
            return json.loads(cached), True
        if dataset not in self.sources:
            self.sources[dataset] = prepared(source['path'], formulas)
        frame, compiler = self.sources[dataset]
        result = run_item(frame, compiler, item, context)
        self.cache.put(key, json.dumps(result, allow_nan=False))
        return result, False

    def validate_definition(self):
        from studio.dashboard.filters import filtered
        from studio.dashboard.query import prepared

        for dataset, source in self.payload['sources'].items():
            formulas = [
                f for f in self.definition['formulas'] if f['datasetId'] == dataset
            ]
            frame, _ = prepared(source['path'], formulas)
            filters = [
                f
                for f in self.definition['filters'] + self.page['filters']
                if f['datasetId'] == dataset
            ]
            filtered(frame, filters).collect_schema()

    def run(self):
        from studio.dashboard.query import DECORATIONS

        results = {}
        if self.payload['validateOnly']:
            try:
                self.validate_definition()
            except Exception as error:
                return {'definition': {'error': str(error)}}
        for item in self.page['items']:
            if item['kind'] in DECORATIONS or (
                self.payload['detailId'] and self.payload['detailId'] != item['id']
            ):
                continue
            started = time.monotonic()
            try:
                result, cached = self.item(item)
                results[item['id']] = {
                    'data': result,
                    'cached': cached,
                    'computeMs': (time.monotonic() - started) * 1000,
                }
            except Exception as error:
                results[item['id']] = {'error': str(error)}
        return results


def compute(payload, cache):
    if payload.get('operation') == 'filter-values':
        from studio.dashboard.values import filter_values

        return filter_values(payload)
    return BatchRunner(payload, cache).run()


def worker(connection):
    os.environ['POLARS_MAX_THREADS'] = '2'
    cache = ResultCache()
    try:
        while True:
            payload = connection.recv()
            if payload is None:
                return
            try:
                connection.send({'results': compute(payload, cache)})
            except Exception as error:
                connection.send({'error': str(error)})
    except (EOFError, BrokenPipeError):
        return
    finally:
        connection.close()


class Supervisor:
    def __init__(self, timeout=None):
        self.timeout = timeout or float(
            os.environ.get('DASHBOARD_TIMEOUT_SECONDS', '30')
        )
        self.lock = asyncio.Lock()
        self.process = None
        self.connection = None

    def start(self):
        if self.process and self.process.is_alive():
            return
        self.stop()
        context = multiprocessing.get_context('spawn')
        parent, child = context.Pipe()
        self.process = context.Process(target=worker, args=(child,), daemon=True)
        self.process.start()
        child.close()
        self.connection = parent

    def stop(self):
        if self.process:
            if self.process.is_alive():
                self.process.terminate()
            self.process.join(timeout=1)
            if self.process.is_alive():
                self.process.kill()
                self.process.join(timeout=1)
            self.process.close()
        if self.connection:
            self.connection.close()
        self.process = self.connection = None

    async def run(self, payload, disconnected=None):
        async with self.lock:
            if disconnected and await disconnected():
                raise asyncio.CancelledError
            self.start()
            try:
                self.connection.send(payload)
                deadline = time.monotonic() + self.timeout
                while not self.connection.poll():
                    if time.monotonic() >= deadline:
                        raise TimeoutError('Dashboard query exceeded its time limit')
                    if disconnected and await disconnected():
                        raise asyncio.CancelledError
                    if not self.process.is_alive():
                        raise RuntimeError('Dashboard query process stopped')
                    await asyncio.sleep(0.02)
                response = self.connection.recv()
                if 'error' in response:
                    raise ValueError(response['error'])
                return response['results']
            except BaseException:
                self.stop()
                raise


@asynccontextmanager
async def lifespan(app):
    supervisor = Supervisor()
    supervisor.start()
    app.state.dashboard_queries = supervisor
    try:
        yield
    finally:
        supervisor.stop()
