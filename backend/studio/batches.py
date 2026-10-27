"""Atomic composition of native searches, baseline recipes and target alternatives."""

from copy import deepcopy
from uuid import uuid4

from empml.hpo import generate_params_list
from studio.baselines import baseline_catalog
from studio.best_experiment import execution_reference
from studio.hpo import search_combinations
from studio.jobs import submit_launch, validate_experiment
from studio.records import require
from studio.schemas import PipelineInput
from studio.target import target_catalog


def algorithm_plan(source, lab):
    if source.kind == 'baseline':
        presets = baseline_catalog(lab['problem'])
        return [
            {
                'modelAlgorithm': preset['modelAlgorithm'],
                'baselinePresetId': preset['id'],
            }
            for preset in presets
        ], {'type': 'baseline'}
    base = {
        'modelAlgorithm': source.modelAlgorithm,
        'hyperparameters': source.hyperparameters,
        'baselinePresetId': source.baselinePresetId,
    }
    if not source.search:
        return [base], {'type': 'batch'}
    if source.baselinePresetId:
        raise ValueError('Baseline recipes have fixed parameters')
    search = source.search
    if set(source.hyperparameters) & set(search.parameterGrid):
        raise ValueError('A parameter cannot be both fixed and searched')
    metric = search.primaryMetric
    if metric is not None and metric not in lab['metrics']:
        raise ValueError('Select a laboratory metric')
    combinations, count = search_combinations(search)
    trials = generate_params_list(
        search.parameterGrid, search.searchType, count, search.randomSeed
    )
    return [
        {**base, 'hyperparameters': {**source.hyperparameters, **trial}}
        for trial in trials
    ], {
        **search.model_dump(),
        'type': 'hpo',
        'primaryMetric': metric,
        'numSamples': count,
        'combinations': combinations,
    }


def batch_targets(body, lab):
    targets = body.targetTransforms or [None]
    allowed = {None} | {item['name'] for item in target_catalog()}
    if not set(targets) <= allowed:
        raise ValueError('Unknown target transformation')
    if lab['problem'] == 'binary' and targets != [None]:
        raise ValueError('Binary laboratories require the original target')
    return targets


def batch_groups(body, lab):
    targets = batch_targets(body, lab)
    plans = [(source, *algorithm_plan(source, lab)) for source in body.algorithms]
    total = sum(len(trials) for _, trials, _ in plans) * len(targets)
    if total > 256:
        raise ValueError('A batch requires at most 256 experiments')
    groups = []
    for source_index, (source, trials, metadata) in enumerate(plans, 1):
        # Sample once above; reuse the exact ordered trials for every target.
        for target in targets:
            label = f'{body.common.name} · {source_index} · {target or "Original"}'
            common = {**body.common.model_dump(), 'targetTransform': target}
            configs = expand_trials(common, trials, label if total > 1 else None, lab)
            groups.append((source.id, target, configs, {**metadata, 'name': label}))
    return groups, total


def expand_trials(common, trials, label, lab):
    configs = []
    for index, trial in enumerate(trials, 1):
        config = PipelineInput(**common, **deepcopy(trial)).model_dump()
        suffix = trial.get('baselinePresetId') or trial['modelAlgorithm']
        if label:
            config['name'] = f'{label} · {suffix} · {index}'[:200]
        validate_experiment(config, lab)
        configs.append(config)
    return configs


def submit_batch(db, laboratory_id, body):
    lab = require(db, laboratory_id, 'laboratory').data
    options = body.executionOptions.model_dump()
    execution_reference(db, lab, options)
    groups, total = batch_groups(body, lab)
    batch_id = uuid4().hex
    experiments = []
    # Nothing is inserted until every expanded configuration has been validated.
    for source_id, target, configs, metadata in groups:
        batch = {
            'id': batch_id,
            'sourceConfigurationId': source_id,
            'targetTransform': target,
            'total': total,
            'offset': len(experiments),
        }
        launch = submit_launch(
            db,
            laboratory_id,
            configs,
            {**metadata, 'batch': batch, 'executionOptions': options},
        )
        experiments.extend(launch['experiments'])
    return {'batchId': batch_id, 'experiments': experiments}
