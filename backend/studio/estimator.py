"""Recreate models and native transformers for each native Pipeline.fit call."""

import joblib
from empml.base import BaseEstimator
from studio.artifacts import fitted_iterations
from studio.context import FoldContext
from studio.pipeline import check_model_features, transform_partitions, verify_rows
from studio.serialization import json_safe
from studio.training import create_model, fit_model, predict
from studio.validation import inner_split


class PipelineEstimator(BaseEstimator):
    def __init__(self, config, lab, directory):
        self.config = config
        self.lab = lab
        self.directory = directory
        self.folds = []

    def fit(self, df):
        fold = len(self.folds) + 1
        context = FoldContext(self.config, self.lab, fold, self.directory)
        train = df.collect()
        others = []
        if self.config['earlyStopping']:
            train, inner = inner_split(train, self.lab, self.config)
            others = [inner]
        train, others, reports, self.transformers = transform_partitions(
            train, others, context
        )
        for partition in [train, *others]:
            check_model_features(partition, self.config, self.lab, fold)
        self.model = create_model(self.config, self.lab)
        fit_model(self.model, train, others[0] if others else None, context)
        effective = (
            self.model.get_all_params()
            if self.config['modelAlgorithm'] == 'CatBoost'
            else self.model.get_params()
        )
        self.folds.append(
            {
                'fold': fold,
                'effectiveParameters': json_safe(effective),
                'schema': reports,
                **fitted_iterations(self.model, self.config['modelAlgorithm']),
            }
        )
        joblib.dump(
            {
                'steps': self.transformers,
                'model': self.model,
                'configuration': self.config,
            },
            self.directory / f'fold-{fold}.joblib',
        )
        return self

    def predict(self, df):
        frame = df.collect()
        for transformer in self.transformers:
            transformed = transformer.transform(frame.lazy()).collect()
            verify_rows(frame, transformed, self.lab['targetVariable'])
            frame = transformed
        check_model_features(frame, self.config, self.lab, len(self.folds))
        try:
            return predict(self.model, frame, self.config, self.lab)
        except Exception as error:
            raise ValueError(
                f'Fold {len(self.folds)}, model {self.config["modelAlgorithm"]}: {error}'
            ) from error
