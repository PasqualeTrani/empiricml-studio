"""Fit native steps only on training rows and verify every boundary."""

from studio.catalog import build_transformer
from studio.context import FoldContext
from studio.outputs import generated_names
from studio.validation import ROW_ID


def schema(frame):
    return [
        {'name': name, 'type': str(dtype)}
        for name, dtype in frame.schema.items()
        if name != ROW_ID
    ]


def verify_rows(before, after, target):
    if (
        ROW_ID not in after.columns
        or after[ROW_ID].to_list() != before[ROW_ID].to_list()
    ):
        raise ValueError('Transformer changed row identity or ordering')
    if target is not None and (
        target not in after.columns or not before[target].equals(after[target])
    ):
        raise ValueError('Transformer removed or overwrote the protected target')


def check_inputs(parameters, protected):
    for key in ('features', 'feature_pairs'):
        values = parameters.get(key, [])
        flattened = (
            [item for pair in values for item in pair]
            if key == 'feature_pairs'
            else values
        )
        if set(flattened) & protected:
            raise ValueError(
                'Target and technical identifiers cannot be transformer features'
            )
        if len(flattened) != len(set(flattened)) and key == 'features':
            raise ValueError('Transformer feature names must be unique')
    if parameters.get('lag_col') in protected:
        raise ValueError('Lag inputs cannot include target or technical identifiers')
    if parameters.get('encoder_col') == ROW_ID:
        raise ValueError('Technical identifiers cannot be encoder targets')
    if parameters.get('new_feature') in protected:
        raise ValueError('Cannot overwrite a protected column')


class BlockedStep(ValueError):
    """Preserve the successfully transformed prefix for preview consumers."""

    def __init__(self, message, step_id, frame, reports):
        super().__init__(message)
        self.step_id = step_id
        self.frame = frame
        self.reports = reports


def transform_partitions(train, others, context: FoldContext):
    config, lab, fold = context.configuration, context.laboratory, context.fold
    reports, fitted = [], []
    protected = {ROW_ID, lab['targetVariable']}
    for index, step in enumerate(config['steps'], 1):
        completed = train
        try:
            if any(
                step['parameters'].get(key) == []
                for key in ('features', 'feature_pairs')
            ):
                raise ValueError('Select input features for this step')
            check_inputs(step['parameters'], protected)
            transformer = build_transformer(step)
            expected = generated_names(transformer)
            if expected is not None and protected & set(expected):
                raise ValueError(
                    'Transformer output would overwrite a protected column'
                )
            transformer.fit(train.lazy())
            before = train
            train = transformer.transform(train.lazy()).collect()
            verify_rows(before, train, lab['targetVariable'])
            transformed = []
            for other in others:
                output = transformer.transform(other.lazy()).collect()
                verify_rows(other, output, lab['targetVariable'])
                transformed.append(output)
            others = transformed
            reports.append(
                {
                    'stepId': step['id'],
                    'parameterOutputs': list(getattr(transformer, 'features', []))
                    if getattr(transformer, 'replace_original', False)
                    else expected,
                    'columns': schema(train),
                    'created': [c for c in train.columns if c not in before.columns],
                    'replaced': [
                        c
                        for c in train.columns
                        if c in before.columns and not train[c].equals(before[c])
                    ],
                    'removed': [c for c in before.columns if c not in train.columns],
                }
            )
            fitted.append(transformer)
        except Exception as error:
            raise BlockedStep(
                f'Fold {fold}, step {index} ({step["transformer"]}): {error}',
                step['id'],
                completed,
                reports,
            ) from error
    return train, others, reports, fitted


def check_model_features(frame, config, lab, fold):
    features = config['features']
    if not features:
        raise ValueError('Select at least one model feature')
    if {ROW_ID, lab['targetVariable']} & set(features):
        raise ValueError('Target and technical identifiers cannot be model features')
    missing = set(features) - set(frame.columns)
    if missing:
        raise ValueError(f'Fold {fold}, model: missing features {sorted(missing)}')
