"""Series retain observations and null gaps; no implicit aggregation or sampling."""

import json
import math
from datetime import timedelta
from decimal import Decimal

from studio.serialization import json_safe


def missing_value(value):
    return value is None or (
        isinstance(value, (float, Decimal)) and not math.isfinite(value)
    )


def finite(value):
    return (
        isinstance(value, (int, float, Decimal))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def plot_value(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, timedelta):
        return value.total_seconds()
    return json_safe(value)


def point_value(row, config, measure):
    x, y = row[config['x']], row[measure]
    invalid_x = missing_value(x)
    if config['kind'] == 'scatter':
        invalid_x = not finite(x)
    if invalid_x:
        return {'x': None, 'y': None}
    return {'x': plot_value(x), 'y': plot_value(y) if finite(y) else None}


def add_series(series, key, name):
    if key not in series:
        if len(series) >= 20:
            raise ValueError(
                'Chart limit exceeded; filter or aggregate the data in the ETL'
            )
        series[key] = {'name': name, 'points': []}
    return series[key]['points']


def check_category(duplicates, key, point):
    if point['x'] is None:
        return
    identity = (key, json.dumps(point['x'], sort_keys=True))
    if identity in duplicates:
        raise ValueError(
            'Duplicate category within a bar series; aggregate or pivot in the ETL'
        )
    duplicates.add(identity)


def series_snapshot(rows, config):
    series, duplicates, missing = {}, set(), 0
    for row in rows:
        group = row.get(config['group'])
        for measure in config['y']:
            key = (json.dumps(json_safe(group), sort_keys=True), measure)
            name = f'{group} · {measure}' if config['group'] else measure
            points = add_series(series, key, name)
            point = point_value(row, config, measure)
            missing += int(missing_observation(point, group, config))
            if config['kind'] == 'bar':
                check_category(duplicates, key, point)
            points.append(point)
    return {'series': list(series.values()), 'missing': missing}


def missing_observation(point, group, config):
    return point['y'] is None or (config['group'] is not None and missing_value(group))
