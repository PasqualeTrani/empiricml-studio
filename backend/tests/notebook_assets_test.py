"""Version two snapshots keep observations on the server."""

import struct

import polars as pl
import pytest
from studio.db import DATA_DIR
from studio.notebook_charts import generate_chart
from studio.notebook_schemas import ChartConfiguration


def job(kind='trend', **values):
    return {
        'id': 'asset-test',
        'notebookId': 'isolated-notebook',
        'configuration': {
            'definition': {},
            'chart': ChartConfiguration(
                kind=kind, x='x', y=['y'], **values
            ).model_dump(),
        },
        'inputVersions': {},
    }


@pytest.mark.parametrize('kind', ['trend', 'bar', 'scatter', 'histogram'])
def test_png_descriptor_has_no_observations(kind):
    result = generate_chart(
        pl.DataFrame({'x': range(12), 'y': range(12)}).lazy(), job(kind)
    )
    assert result['formatVersion'] == 2
    assert result['snapshot']['type'] == 'png'
    assert 'series' not in result['snapshot']
    image = (DATA_DIR / result['snapshot']['path']).read_bytes()
    assert image[:8] == b'\x89PNG\r\n\x1a\n'
    assert struct.unpack('>II', image[16:24]) == (1600, 1000)


def test_table_retains_full_output_as_parquet():
    frame = pl.DataFrame({'x': range(30000), 'y': range(30000), 'other': ['a'] * 30000})
    result = generate_chart(frame.lazy(), job('table', columns=['y', 'x']))
    assert result['snapshot']['rowCount'] == 30000
    assert 'rows' not in result['snapshot']
    saved = pl.read_parquet(DATA_DIR / result['snapshot']['path'])
    assert saved.columns == ['x', 'y', 'other']
    assert saved.equals(frame)


def test_series_limit_reports_actual_count_and_bar_duplicates():
    frame = pl.DataFrame({'x': range(101), 'y': range(101), 'group': range(101)})
    with pytest.raises(ValueError, match='101 series.*100'):
        generate_chart(frame.lazy(), job(group='group'))
    duplicate = pl.DataFrame({'x': ['a', 'a'], 'y': [1, 2]})
    with pytest.raises(ValueError, match='Duplicate category'):
        generate_chart(duplicate.lazy(), job('bar'))


def test_temporal_null_infinite_and_decimal_values():
    from datetime import date, time
    from decimal import Decimal

    from studio.notebook_png import prepare_series, x_values

    frame = pl.DataFrame(
        {
            'x': [date(2026, 3, 1), date(2026, 1, 1), date(2026, 2, 1)],
            'y': [3.0, 1.0, float('inf')],
        }
    )
    parts, stats = prepare_series(frame.lazy(), job()['configuration']['chart'])
    assert parts[0]['x'].to_list() == sorted(frame['x'].to_list())
    assert stats['missing'] == 1
    result = generate_chart(frame.lazy(), job())
    assert result['snapshot']['missing'] == 1
    times = pl.DataFrame(
        {'x': [time(9, 30), time(10, 30)], 'y': [Decimal('1.25'), Decimal('2.50')]}
    )
    assert x_values(times, 'x').tolist() == [9.5 / 24, 10.5 / 24]
    assert generate_chart(times.lazy(), job())['snapshot']['missing'] == 0


@pytest.mark.parametrize('kind', ['trend', 'bar', 'scatter', 'histogram'])
def test_empty_png_is_valid(kind):
    result = generate_chart(
        pl.DataFrame(schema={'x': pl.Float64, 'y': pl.Float64}).lazy(), job(kind)
    )
    assert result['snapshot']['observations'] == 0


def test_histogram_full_input_and_unrepresentable_range():
    from studio.notebook_histogram import histogram

    config = job('histogram', bins=10)['configuration']['chart']
    values = pl.DataFrame(
        {'x': [float(i) for i in range(20001)] + [None, float('nan'), float('inf')]}
    )
    result = histogram(values.lazy(), config)
    assert result['missing'] == 3
    assert sum(item['count'] for item in result['bins']) == 20001
    assert result['bins'][-1]['end'] == 20000
    with pytest.raises(ValueError, match='not representable'):
        histogram(pl.DataFrame({'x': [-1e308, 1e308]}).lazy(), config)


@pytest.mark.parametrize('kind', ['trend', 'scatter'])
def test_million_observations_without_pandas(kind, monkeypatch):
    def forbidden(*_args, **_kwargs):
        raise AssertionError('Whole-frame conversion is forbidden')

    monkeypatch.setattr(pl.DataFrame, 'to_pandas', forbidden)
    monkeypatch.setattr(pl.DataFrame, 'to_numpy', forbidden)
    monkeypatch.setattr(pl.DataFrame, 'to_dicts', forbidden)
    frame = pl.DataFrame({'x': range(1_000_000), 'y': range(1_000_000)})
    result = generate_chart(frame.lazy(), job(kind))
    assert result['snapshot']['observations'] == 1_000_000
    assert result['snapshot']['bytes'] < 2 * 1024**2


def test_partial_write_cleanup(monkeypatch):
    from studio.notebook_storage import storage_directory

    def fail(*_args, **_kwargs):
        raise OSError('Disk write failed')

    monkeypatch.setattr('studio.notebook_charts.publish_file', fail)
    with pytest.raises(OSError, match='Disk write failed'):
        generate_chart(pl.DataFrame({'x': [1], 'y': [2]}).lazy(), job())
    assert not list(
        storage_directory('isolated-notebook', 'asset-test').glob('*.partial')
    )
