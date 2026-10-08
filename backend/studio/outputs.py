"""Column names determined solely by native transformer parameters."""


def generated_names(transformer):
    name = type(transformer).__name__
    if name == 'DummyEncoder':
        return None
    if name == 'PCATransformer':
        return [f'{transformer.prefix}{i}' for i in range(transformer.n_components)]
    if name == 'InteractionFeatures':
        return [f'{a}{transformer.separator}{b}' for a, b in transformer.feature_pairs]
    if name == 'GenerateLags':
        return [
            f'{transformer.lag_col}_lag{i}{transformer.lag_frequency}'
            for i in range(
                transformer.lag_min, transformer.lag_max + 1, transformer.lag_step
            )
        ]
    return named_feature_outputs(transformer)


def named_feature_outputs(transformer):
    if hasattr(transformer, 'new_feature'):
        return [transformer.new_feature]
    prefix = getattr(transformer, 'prefix', '')
    suffix = getattr(transformer, 'suffix', '')
    return [f'{prefix}{name}{suffix}' for name in getattr(transformer, 'features', [])]
