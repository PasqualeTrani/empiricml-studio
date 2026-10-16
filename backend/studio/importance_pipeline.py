"""Expose fitted Studio preprocessing and final inputs to native importance."""

from empml.base import BaseEstimator, BaseTransformer
from empml.pipeline import Pipeline
from studio.estimator import PipelineEstimator
from studio.pipeline import check_model_features, verify_rows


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
        return estimator.predict_inputs(frame)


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


class SavedImportancePipeline(ImportancePipeline):
    """Satisfy native fit calls by loading the corresponding immutable fold."""

    def __init__(self, config, lab, directory, folds):
        super().__init__(config, lab, directory)
        self.saved_folds = folds
        self.position = 0
        expected = {f'fold-{i}.joblib' for i in range(1, len(folds) + 1)}
        if {path.name for path in directory.glob('fold-*.joblib')} != expected:
            raise ValueError(
                'Saved fold artifacts are missing or the fold count differs'
            )
        # Validate every artifact before computing any importance.
        for fold in range(1, len(folds) + 1):
            self.load_fold(fold)

    def load_fold(self, fold):
        import joblib

        try:
            artifact = joblib.load(self.estimator.directory / f'fold-{fold}.joblib')
            if artifact['configuration'] != self.estimator.config:
                raise ValueError('configuration does not match the experiment')
            if not isinstance(artifact['steps'], list) or artifact['model'] is None:
                raise ValueError('missing fitted preprocessing or model')
            predictor = artifact.get('predictor')
            if predictor is None and self.estimator.config.get('targetTransform'):
                raise ValueError('target transformation requires the saved predictor')
            if predictor is not None and not callable(
                getattr(predictor, 'predict', None)
            ):
                raise ValueError('incompatible saved predictor')
            return artifact
        except Exception as error:
            raise ValueError(
                f'Saved fold {fold} is unavailable or incompatible: {error}'
            ) from error

    def fit(self, lf, **fit_params):
        self.position += 1
        if self.position > len(self.saved_folds):
            raise ValueError('Saved fold count does not match the checkpoint')
        artifact = self.load_fold(self.position)
        self.estimator.transformers = artifact['steps']
        self.estimator.model = artifact['model']
        if artifact.get('predictor') is not None:
            self.estimator.predictor = artifact['predictor']
        elif hasattr(self.estimator, 'predictor'):
            del self.estimator.predictor
        self.estimator.folds.append(self.saved_folds[self.position - 1])
        return self
