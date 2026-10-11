"""Expose fitted Studio preprocessing and final inputs to native importance."""

from empml.base import BaseEstimator, BaseTransformer
from empml.pipeline import Pipeline
from studio.estimator import PipelineEstimator
from studio.pipeline import check_model_features, verify_rows
from studio.training import predict


class FittedPreprocessing(BaseTransformer):
    def __init__(self, estimator):
        self.estimator = estimator

    def fit(self, df):
        return self

    def transform(self, df):
        frame = df.collect()
        for transformer in self.estimator.transformers:
            transformed = transformer.transform(frame.lazy()).collect()
            verify_rows(frame, transformed, self.estimator.lab['targetVariable'])
            frame = transformed
        return frame.lazy()


class FittedPredictor(BaseEstimator):
    def __init__(self, estimator):
        self.estimator = estimator
        self.features = list(estimator.config['features'])

    def fit(self, df):
        return self

    def predict(self, df):
        estimator = self.estimator
        frame = df.collect()
        check_model_features(
            frame, estimator.config, estimator.lab, len(estimator.folds)
        )
        return predict(estimator.model, frame, estimator.config, estimator.lab)


class ImportancePipeline(Pipeline):
    def __init__(self, config, lab, directory):
        self.estimator = PipelineEstimator(config, lab, directory)
        super().__init__(
            [
                ('preprocessing', FittedPreprocessing(self.estimator)),
                ('model', FittedPredictor(self.estimator)),
            ],
            name=config['name'],
            description=config['description'],
        )

    def fit(self, lf, **fit_params):
        self.estimator.fit(lf)
        return self
