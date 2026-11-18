"""Recreate models and native transformers for each native Pipeline.fit call."""

import joblib
from empml.base import BaseEstimator
from empml.errors import TargetTransformError
from studio.baselines import fitted_metadata
from studio.context import FoldContext
from studio.pipeline import check_model_features, transform_partitions, verify_rows
from studio.target import fit_predictor
from studio.training import create_model, predict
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
        self.predictor = fit_predictor(
            self.model, train, others[0] if others else None, context
        )
        self.folds.append(
            {
                'fold': fold,
                'trainingRows': train.height,
                'earlyStoppingRows': others[0].height if others else 0,
                'schema': reports,
                **fitted_metadata(self.model, self.config['modelAlgorithm']),
            }
        )
        joblib.dump(
            {
                'steps': self.transformers,
                'model': self.model,
                'predictor': self.predictor,
                'configuration': self.config,
            },
            self.directory / f'fold-{fold}.joblib',
        )
        return self

    def predict(self, df):
        frame = df.collect()
        target = (
            self.lab['targetVariable']
            if self.lab['targetVariable'] in frame.columns
            else None
        )
        for transformer in self.transformers:
            transformed = transformer.transform(frame.lazy()).collect()
            verify_rows(frame, transformed, target)
            frame = transformed
        check_model_features(frame, self.config, self.lab, len(self.folds))
        try:
            return self.predict_inputs(frame)
        except TargetTransformError:
            raise
        except Exception as error:
            raise ValueError(
                f'Fold {len(self.folds)}, model {self.config["modelAlgorithm"]}: {error}'
            ) from error

    def predict_inputs(self, frame):
        if hasattr(self, 'predictor'):
            return self.predictor.predict(frame.lazy())
        return predict(self.model, frame, self.config, self.lab)
