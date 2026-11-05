"""Agg rendering without observation dictionaries or pandas conversion."""

import matplotlib

matplotlib.use('Agg')

import numpy as np
import polars as pl
from matplotlib import colormaps, dates, rc_context
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from matplotlib.ticker import FuncFormatter, MaxNLocator
from studio.notebook_histogram import histogram

MAX_SERIES = 100
BACKGROUND = '#000b29'
FOREGROUND = '#EBD4CB'


def valid(column, dtype):
    expression = pl.col(column).is_not_null()
    if dtype.is_numeric():
        expression &= pl.col(column).cast(pl.Float64).is_finite()
    return expression.fill_null(False)


def prepare_series(frame, config):
    schema = frame.collect_schema()
    group = config.get('group')
    groups = frame.select(pl.col(group).n_unique()).collect().item() if group else 1
    count = groups * len(config['y'])
    if count > MAX_SERIES:
        raise ValueError(
            f'Chart has {count} series; the maximum is {MAX_SERIES}. Reduce measures or filter groups in the ETL'
        )
    if config['kind'] == 'trend':
        frame = frame.sort(config['x'], maintain_order=True)
    data = frame.collect()
    x_valid = valid(config['x'], schema[config['x']])
    group_valid = valid(group, schema[group]) if group else pl.lit(True)
    missing = sum(
        data.select((~(x_valid & group_valid & valid(y, schema[y]))).sum()).item()
        for y in config['y']
    )
    partitions = data.partition_by(group, maintain_order=True) if group else [data]
    return partitions, {
        'missing': missing,
        'observations': data.height * len(config['y']),
        'seriesCount': count,
    }


def x_values(data, name):
    series = data[name]
    if series.dtype == pl.Time:
        return series.cast(pl.Int64).cast(pl.Float64).to_numpy() / 86_400_000_000_000
    if isinstance(series.dtype, pl.Duration):
        return series.dt.total_microseconds().cast(pl.Float64).to_numpy() / 1_000_000
    if series.dtype.is_numeric():
        return series.cast(pl.Float64).to_numpy()
    return series.to_numpy()


def bar_categories(partitions, config):
    if config['kind'] != 'bar':
        return None
    x = config['x']
    data = pl.concat([part.select(x) for part in partitions])
    return (
        data.filter(valid(x, data.schema[x])).unique(maintain_order=True)[x].to_list()
    )


def bar_partition(part, config):
    if config['kind'] != 'bar':
        return part
    x = config['x']
    part = part.filter(valid(x, part.schema[x]))
    if part[x].n_unique() != part.height:
        raise ValueError('Duplicate category within a bar series; aggregate in the ETL')
    return part


def plot_measure(axis, part, config, style):
    measure, index, total, color, categories = style
    label = (
        f'{part[config["group"]][0]} · {measure}'
        if config.get('group') and part.height
        else measure
    )
    y = part[measure].cast(pl.Float64).to_numpy().copy()
    y[~np.isfinite(y)] = np.nan
    x = config['x']
    if categories is not None:
        positions = {value: i for i, value in enumerate(categories)}
        locations = np.array([positions[v] for v in part[x].to_list()])
        axis.bar(
            locations + (index - (total - 1) / 2) * 0.8 / total,
            y,
            width=0.8 / total,
            label=label,
            color=color,
        )
    elif config['kind'] == 'scatter':
        axis.scatter(
            x_values(part, x),
            y,
            s=5,
            alpha=0.65,
            label=label,
            color=color,
            edgecolors='none',
        )
    else:
        axis.plot(x_values(part, x), y, linewidth=1.4, label=label, color=color)


def draw_series(axis, partitions, config):
    total = max(1, len(partitions) * len(config['y']))
    palette = colormaps['tab20'] if total <= 20 else colormaps['turbo']
    categories = bar_categories(partitions, config)
    index = 0
    for part in partitions:
        part = bar_partition(part, config)
        for measure in config['y']:
            color = palette(index / max(1, total - 1))
            plot_measure(axis, part, config, (measure, index, total, color, categories))
            index += 1
    if categories is not None:
        axis.set_xticks(
            range(len(categories)),
            [str(value) for value in categories],
            rotation=30,
            ha='right',
        )
    if 0 < index <= 20:
        axis.legend(fontsize=9, facecolor=BACKGROUND, labelcolor=FOREGROUND, loc='best')


def render_png(frame, config, path):
    with rc_context(
        {'path.simplify': False, 'agg.path.chunksize': 10000, 'font.size': 12}
    ):
        figure = Figure(
            figsize=(16, 10), dpi=100, facecolor=BACKGROUND, layout='constrained'
        )
        FigureCanvasAgg(figure)
        axis = figure.add_subplot()
        axis.set_facecolor(BACKGROUND)
        axis.tick_params(colors=FOREGROUND)
        axis.xaxis.get_offset_text().set_color(FOREGROUND)
        axis.yaxis.get_offset_text().set_color(FOREGROUND)
        for spine in axis.spines.values():
            spine.set_color('#33445f')
        axis.grid(alpha=0.18, color=FOREGROUND)
        axis.set_axisbelow(True)
        axis.set_xlabel(config['x'], color=FOREGROUND)
        axis.set_ylabel(
            'Conteggio' if config['kind'] == 'histogram' else ' · '.join(config['y']),
            color=FOREGROUND,
        )
        axis.set_title(config['title'], color=FOREGROUND, pad=20)
        if config['kind'] == 'histogram':
            result = histogram(frame, config)
            bins = result['bins']
            axis.bar(
                [b['start'] for b in bins],
                [b['count'] for b in bins],
                width=[b['end'] - b['start'] for b in bins],
                align='edge',
                color='#CA827B',
                edgecolor=BACKGROUND,
            )
            stats = {
                'missing': result['missing'],
                'observations': sum(b['count'] for b in bins) + result['missing'],
                'seriesCount': 1,
            }
        else:
            partitions, stats = prepare_series(frame, config)
            draw_series(axis, partitions, config)
        dtype = frame.collect_schema()[config['x']]
        if dtype == pl.Date or isinstance(dtype, pl.Datetime):
            locator = dates.AutoDateLocator()
            axis.xaxis.set_major_locator(locator)
            axis.xaxis.set_major_formatter(dates.ConciseDateFormatter(locator))
        elif dtype == pl.Time:
            axis.xaxis.set_major_formatter(
                FuncFormatter(
                    lambda value, _: (
                        f'{int(value * 24):02d}:{int(value * 1440) % 60:02d}'
                    )
                )
            )
        elif config['kind'] != 'bar':
            axis.xaxis.set_major_locator(MaxNLocator(nbins=10))
        if stats['observations'] == 0:
            axis.text(
                0.5,
                0.5,
                'Nessun valore rappresentabile.',
                color=FOREGROUND,
                ha='center',
                transform=axis.transAxes,
            )
        figure.savefig(path, format='png', dpi=100, facecolor=BACKGROUND)
        figure.clear()
        return stats
