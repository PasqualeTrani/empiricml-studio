"""Native target inversion around Studio's existing model training boundary."""

import polars as pl
from empml import target
from empml.base import BaseEstimator
from studio.training import fit_model, predict

TRANSFORMS = {
    name: getattr(target, name)
    for name in [
        'Log1pTarget',
        'SquareTarget',
        'SqrtTarget',
        'CubeTarget',
        'ReciprocalTarget',
    ]
}


def target_catalog():
    return [{'name': name, 'domain': cls.domain} for name, cls in TRANSFORMS.items()]


def transform_target(frame, name, column):
    transform = TRANSFORMS[name]()
    value = pl.col(column).cast(pl.Float64)
    invalid = frame.select(transform.out_of_domain(value).sum()).item()
    if invalid:
        raise ValueError(
            f'{name}: {invalid} invalid target values; requires {transform.domain}'
        )
    transformed = frame.with_columns(transform.forward(value).alias(column))
    invalid = transformed.select((~pl.col(column).is_finite()).sum()).item()
    if invalid:
        raise ValueError(
            f'{name}: {invalid} nonfinite transformed target values (overflow)'
        )
    return transformed


class ModelTraining(BaseEstimator):
    def __init__(self, model, inner, context):
        self.model = model
        self.inner = inner
        self.context = context

    def fit(self, df):
        fit_model(self.model, df.collect(), self.inner, self.context)
        # Do not retain training rows in the fitted artifact.
        self.inner = None
        return self

    def predict(self, df):
        return predict(
            self.model,
            df.collect(),
            self.context.configuration,
            self.context.laboratory,
        )


def fit_predictor(model, train, inner, context):
    name = context.configuration.get('targetTransform')
    if name:
        column = context.laboratory['targetVariable']
        transform_target(train, name, column)
        if inner is not None:
            inner = transform_target(inner, name, column)
    predictor = ModelTraining(model, inner, context)
    if name:
        predictor = target.TransformedTargetRegressor(
            predictor, TRANSFORMS[name](), target=column
        )
    predictor.fit(train.lazy())
    return predictor
