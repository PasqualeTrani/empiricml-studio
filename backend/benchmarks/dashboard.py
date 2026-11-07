"""Reproducible two-dataset, twelve-tile cold/warm worker benchmark."""

import asyncio
import json
import os
import platform
import tempfile
import time
from pathlib import Path

import polars as pl
from studio.dashboard.schemas import Batch, Definition, Item
from studio.dashboard.worker import Supervisor


def payload(directory, count):
    sources = {}
    for index in range(2):
        path = directory / f'{count}-{index}.parquet'
        frame = pl.DataFrame({'x': range(count)}).with_columns(
            (pl.col('x') % 50).cast(pl.String).alias('category'),
            (pl.col('x') % 5).cast(pl.String).alias('group'),
            (pl.col('x') * 1.25).alias('y'),
        )
        frame.write_parquet(path)
        sources[str(index)] = {'path': str(path), 'version': path.name}
    items = []
    for index in range(12):
        item = Item(
            id=str(index),
            kind='bar',
            datasetId=str(index % 2),
            layout={'x': (index % 3) * 8, 'y': (index // 3) * 10},
            query={
                'dimensions': ['category'],
                'measures': [
                    {
                        'column': 'y',
                        'aggregation': ['sum', 'mean', 'median', 'min', 'max', 'std'][
                            index // 2
                        ],
                    }
                ],
            },
        )
        items.append(item)
    definition = Definition(
        datasetIds=['0', '1'],
        pages=[{'id': 'page', 'title': 'Benchmark', 'scroll': True, 'items': items}],
    )
    batch = Batch(
        definition=definition,
        pageId='page',
        versions={key: value['version'] for key, value in sources.items()},
    ).model_dump()
    return {**batch, 'sources': sources}


async def benchmark():
    print(
        json.dumps(
            {
                'cpu': platform.processor(),
                'logicalCpus': os.cpu_count(),
                'polarsThreads': pl.thread_pool_size(),
                'platform': platform.platform(),
            }
        ),
        flush=True,
    )
    with tempfile.TemporaryDirectory() as temporary:
        for count in [100000, 1000000]:
            supervisor = Supervisor()
            batch = payload(Path(temporary), count)
            try:
                for phase in ['open', 'filter-cold', 'filter-warm']:
                    if phase != 'open':
                        batch['filters'] = [
                            {
                                'datasetId': str(index),
                                'column': 'x',
                                'op': 'range',
                                'values': [count // 4, count // 2],
                            }
                            for index in range(2)
                        ]
                    started = time.monotonic()
                    result = await supervisor.run(batch)
                    assert all('error' not in value for value in result.values()), (
                        result
                    )
                    print(
                        json.dumps(
                            {
                                'rowsPerDataset': count,
                                'phase': phase,
                                'roundTripMs': (time.monotonic() - started) * 1000,
                                'computeMs': sum(
                                    value['computeMs'] for value in result.values()
                                ),
                                'cacheHits': sum(
                                    value['cached'] for value in result.values()
                                ),
                            }
                        ),
                        flush=True,
                    )
            finally:
                supervisor.stop()


if __name__ == '__main__':
    asyncio.run(benchmark())
