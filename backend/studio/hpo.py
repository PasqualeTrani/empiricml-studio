"""Bounded native search generation and summaries derived from launch records."""

import math
from collections import Counter
from copy import deepcopy

import polars as pl
from empml.hpo import generate_params_list, select_hpo_best
from studio.jobs import submit_launch
from studio.metrics import MINIMIZE
from studio.native_lab import metric_columns
from studio.records import records, require


def search_combinations(body):
    grid = body.parameterGrid
    if any(not name or not values for name, values in grid.items()):
        raise ValueError('Every search parameter requires candidate values')
    for values in grid.values():
        if any(value in values[:index] for index, value in enumerate(values)):
            raise ValueError('Search candidates must be distinct')
    combinations = math.prod(len(values) for values in grid.values())
    if combinations > 10000:
        raise ValueError('Search space exceeds 10,000 combinations')
    samples = body.numSamples if body.numSamples is not None else min(64, combinations)
    count = combinations if body.searchType == 'grid' else samples
    if count > 256 or count > combinations:
        raise ValueError(
            'Launch requires at most 256 trials and cannot exceed the grid'
        )
    return combinations, count


def submit_hpo(db, laboratory_id, body):
    if body.configuration.baselinePresetId:
        raise ValueError('Baseline recipes require single mode')
    lab = require(db, laboratory_id, 'laboratory').data
    metric = body.primaryMetric
    if metric is not None and metric not in lab['metrics']:
        raise ValueError('Select a laboratory metric')
    combinations, count = search_combinations(body)
    trials = generate_params_list(
        body.parameterGrid, body.searchType, count, body.randomSeed
    )
    configs = []
    for position, trial in enumerate(trials, 1):
        config = deepcopy(body.configuration.model_dump())
        config['hyperparameters'].update(deepcopy(trial))
        config['name'] = f'{config["name"]} · HPO {position}'
        configs.append(config)
    return submit_launch(
        db,
        laboratory_id,
        configs,
        {
            'type': 'hpo',
            'name': body.configuration.name,
            'parameterGrid': body.parameterGrid,
            'searchType': body.searchType,
            'numSamples': count,
            'randomSeed': body.randomSeed,
            'primaryMetric': metric,
            'combinations': combinations,
        },
    )


def best_trial(lab, trials):
    metric = trials[0]['launch'].get('primaryMetric')
    if metric is None:
        return None
    index = lab['metrics'].index(metric)
    columns = metric_columns(lab)
    score = columns.name('cv_mean_score', index + 1)
    by_native_id = {
        trial['nativeExperimentId']: trial
        for trial in trials
        if trial['status'] == 'completed'
    }
    rows = [
        row
        for row in lab.get('results', {}).get('rows', [])
        if row['experiment_id'] in by_native_id
        and row.get(score) is not None
        and math.isfinite(row[score])
    ]
    if not rows:
        return None
    selected = select_hpo_best(
        pl.DataFrame(rows),
        len(rows),
        [m in MINIMIZE for m in lab['metrics']],
        columns,
        index,
        None,
    )
    # The native selector determines the score; explicitly resolve ties in launch order.
    tied = {row['experiment_id'] for row in rows if row[score] == selected[score]}
    first = next(trial for trial in trials if trial['nativeExperimentId'] in tied)
    return {
        'experimentId': first['id'],
        'name': first['name'],
        'score': selected[score],
    }


def hpo_launches(db, laboratory_id):
    lab = require(db, laboratory_id, 'laboratory').data
    groups = {}
    for record in records(db, 'experiment', laboratory_id):
        launch = record.data.get('launch', {})
        if launch.get('type') == 'hpo':
            groups.setdefault(launch['id'], []).append(record.data)
    summaries = []
    for trials in groups.values():
        trials.sort(key=lambda trial: trial['launch']['position'])
        counts = Counter(trial['status'] for trial in trials)
        summaries.append(
            {
                'launch': trials[0]['launch'],
                'total': len(trials),
                'counts': {
                    state: counts[state]
                    for state in [
                        'queued',
                        'running',
                        'completed',
                        'stopped',
                        'failed',
                        'interrupted',
                    ]
                },
                'best': best_trial(lab, trials),
                'provisional': bool(counts['queued'] + counts['running']),
            }
        )
    return summaries
