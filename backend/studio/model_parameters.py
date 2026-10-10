"""Shared model parameter restrictions for the catalog and execution boundary."""

CPU_PARAMETERS = {
    'device',
    'gpu_id',
    'devices',
    'task_type',
    'n_jobs',
    'nthread',
    'num_threads',
    'thread_count',
}
EARLY_STOPPING_PARAMETERS = {
    'early_stopping',
    'early_stopping_rounds',
    'use_best_model',
    'validation_fraction',
    'od_type',
    'od_wait',
    'od_pval',
}
UNSUPPORTED_PARAMETERS = {
    'objective',
    'loss_function',
    'callbacks',
    'custom_metric',
    'custom_loss',
    'cat_features',
    'text_features',
    'embedding_features',
    'train_dir',
    'save_snapshot',
    'snapshot_file',
    'allow_writing_files',
}


def parameter_restrictions(algorithm, problem):
    restrictions = {
        name: 'CPU and thread limits are controlled by the application.'
        for name in CPU_PARAMETERS
    }
    restrictions.update(
        {
            name: 'Early stopping uses the application training partition; MLP validation stopping is unsupported.'
            for name in EARLY_STOPPING_PARAMETERS
        }
    )
    restrictions.update(
        {
            name: 'Unsupported in the tabular experiment workflow or controlled by the application.'
            for name in UNSUPPORTED_PARAMETERS
        }
    )
    if algorithm == 'CatBoost':
        for name in ['verbose', 'silent', 'logging_level']:
            restrictions[name] = 'Training logging is controlled by the application.'
    if algorithm == 'XGBoost':
        restrictions['enable_categorical'] = (
            'Native categorical input is enabled by the application.'
        )
    if algorithm == 'HistGradientBoosting':
        restrictions['n_iter_no_change'] = 'Patience is controlled by the application.'
    if algorithm == 'SVM' and problem == 'binary':
        restrictions['probability'] = (
            'SVC requires probability=True. This adds calibration training cost and is deprecated in scikit-learn 1.9.1.'
        )
    return restrictions


def validate_model_parameters(algorithm, problem, params, allowed):
    unknown = set(params) - allowed
    if unknown:
        raise ValueError(f'{algorithm}: unknown model parameters: {sorted(unknown)}')
    blocked = parameter_restrictions(algorithm, problem).keys() & params.keys()
    if blocked:
        raise ValueError(
            f'{algorithm}: application-controlled or unsupported parameters: {sorted(blocked)}'
        )
    if params.get('kernel') == 'precomputed' or params.get('metric') == 'precomputed':
        raise ValueError(
            f'{algorithm}: precomputed kernels/distances are unsupported for tabular features'
        )
    weights = params.get('class_weight')
    if isinstance(weights, dict):
        if not set(weights) <= {0, 1, '0', '1'}:
            raise ValueError(
                f'{algorithm}: class_weight keys must use encoded classes 0 and 1'
            )
        normalized = {int(key): value for key, value in weights.items()}
        if len(normalized) != len(weights):
            raise ValueError(f'{algorithm}: duplicate encoded class_weight keys')
        params['class_weight'] = normalized


def execution_parameters(algorithm, allowed, config, problem):
    params = {}
    if algorithm == 'CatBoost':
        params.update(
            task_type='CPU', thread_count=2, verbose=False, allow_writing_files=False
        )
    elif 'n_jobs' in allowed:
        params['n_jobs'] = 2
    if algorithm == 'XGBoost':
        params.update(device='cpu', enable_categorical=True)
        if config['earlyStopping']:
            params['early_stopping_rounds'] = config['earlyStoppingRounds']
    if algorithm == 'SVM' and problem == 'binary':
        params['probability'] = True
    if algorithm == 'MLP':
        params['early_stopping'] = False
    if algorithm == 'HistGradientBoosting':
        params.update(early_stopping=config['earlyStopping'], validation_fraction=None)
        if config['earlyStopping']:
            params['n_iter_no_change'] = config['earlyStoppingRounds']
    return params
