"""Column-level text, date, missing-value and window transformations."""

import polars as pl


def ordered(frame, params):
    if not params['orderBy']:
        raise ValueError('orderBy: select explicit ordering columns')
    return frame.sort(params['orderBy'], maintain_order=True)


def fill(frame, params):
    value = pl.col(params['columns'])
    if params['nan']:
        value = value.fill_nan(None)
    if params['strategy'] == 'value':
        value = value.fill_null(pl.lit(params['value']))
    else:
        frame = ordered(frame, params)
        value = value.fill_null(strategy=params['strategy'])
    return frame.with_columns(value)


def text_column(params):
    if params['action'] == 'concat':
        return pl.concat_str(params['columns'], separator=params['pattern'])
    value = pl.col(params['column'])
    simple = {
        'lower': value.str.to_lowercase,
        'upper': value.str.to_uppercase,
        'trim': value.str.strip_chars,
    }
    action = params['action']
    if action in simple:
        return simple[action]()
    if action == 'replace':
        return value.str.replace_all(params['pattern'], params['replacement'])
    if action == 'extract':
        return value.str.extract(params['pattern'], params['group'])
    if action == 'split':
        return value.str.split(params['pattern'])
    raise ValueError('action: unsupported text operation')


def date_column(params):
    value = pl.col(params['column'])
    action = params['action']
    if action == 'parse':
        return value.str.to_datetime(format=params['format'])
    if action in {'year', 'month', 'day', 'weekday', 'hour', 'minute', 'second'}:
        return getattr(value.dt, action)()
    if action == 'difference':
        difference = value - pl.col(params['other'])
        return getattr(difference.dt, f'total_{params["unit"]}')()
    if action == 'truncate':
        return value.dt.truncate(params['every'])
    timezone_operation = (
        value.dt.convert_time_zone
        if action == 'convert_timezone'
        else value.dt.replace_time_zone
    )
    return timezone_operation(params['timezone'])


def window(frame, params):
    frame = ordered(frame, params)
    value = pl.col(params['column'])
    action = params['action']
    if action in {'lag', 'lead'}:
        value = value.shift(params['offset'] * (1 if action == 'lag' else -1))
    elif action in {'rank', 'dense_rank'}:
        value = value.rank(method='dense' if action == 'dense_rank' else 'average')
    elif action == 'rolling_mean':
        if not params['size']:
            raise ValueError('size: must be positive')
        value = value.rolling_mean(params['size'])
    else:
        value = getattr(value, action)()
    if params['groupBy']:
        value = value.over(params['groupBy'])
    return frame.with_columns(value.alias(params['alias']))
