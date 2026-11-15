"""Public camelCase request contracts; drafts deliberately allow no features."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra='forbid')


class ProjectInput(Contract):
    name: str = Field(min_length=3, max_length=200)
    description: str = ''


class DatasetSelection(Contract):
    projectDatasetId: str
    readMode: Literal['latest', 'all'] = 'latest'


class LaboratoryInput(ProjectInput):
    datasetSelection: DatasetSelection | None = None
    testDatasetSelection: DatasetSelection | None = None
    datasetId: str
    testDatasetId: str | None = None
    targetVariable: str
    problem: Literal['regression', 'binary']
    validationMethod: Literal[
        'KFold',
        'StratifiedKFold',
        'GroupKFold',
        'LeaveOneGroupOut',
        'TrainTestSplit',
        'TimeSeriesSplit',
    ]
    cvFolds: int = Field(default=5, ge=2, le=30)
    randomSeed: int = 42
    groupColumn: str | None = None
    dateColumn: str | None = None
    testSize: float = Field(default=0.2, gt=0, lt=1)
    windows: list[tuple[str, str, str, str]] = Field(default_factory=list)
    metrics: list[str] = Field(min_length=1)
    comparisonMode: Literal['statistical', 'threshold'] = 'threshold'
    thresholdPercent: float = Field(default=1.5, ge=0)
    alpha: float = Field(default=0.05, gt=0, lt=1)
    permutations: int = Field(default=200, ge=20, le=10000)
    allowedWorseFolds: int = Field(default=1, ge=0)

    @model_validator(mode='after')
    def validate_protocol(self):
        if (
            self.validationMethod in {'GroupKFold', 'LeaveOneGroupOut'}
            and not self.groupColumn
        ):
            raise ValueError('Group validation requires a group column')
        if self.validationMethod == 'TimeSeriesSplit' and not (
            self.dateColumn and self.windows
        ):
            raise ValueError(
                'TimeSeriesSplit requires a date column and explicit windows'
            )
        if self.problem == 'regression' and self.validationMethod == 'StratifiedKFold':
            raise ValueError(
                'StratifiedKFold is only available for binary classification'
            )
        return self


class Step(Contract):
    id: str
    transformer: str
    parameters: dict[str, Any] = Field(default_factory=dict)


class CommonPipelineInput(Contract):
    name: str = Field(default='Untitled experiment', min_length=1, max_length=200)
    description: str = ''
    steps: list[Step] = Field(default_factory=list)
    features: list[str] = Field(default_factory=list)
    targetTransform: (
        Literal[
            'Log1pTarget',
            'SquareTarget',
            'SqrtTarget',
            'CubeTarget',
            'ReciprocalTarget',
        ]
        | None
    ) = None
    classificationThreshold: float = Field(default=0.5, gt=0, lt=1)

    @model_validator(mode='after')
    def unique_features(self):
        if len(set(self.features)) != len(self.features) or any(
            not f for f in self.features
        ):
            raise ValueError(
                'Feature names must be nonempty and unique; names are preserved exactly'
            )
        if len({step.id for step in self.steps}) != len(self.steps):
            raise ValueError('Step IDs must be unique')
        return self


class PipelineInput(CommonPipelineInput):
    baselinePresetId: str | None = None
    modelAlgorithm: Literal[
        'XGBoost',
        'LightGBM',
        'CatBoost',
        'LinearRegression',
        'LogisticRegression',
        'KNN',
        'SVM',
        'RandomForest',
        'DecisionTree',
        'HistGradientBoosting',
        'MLP',
    ] = 'XGBoost'
    hyperparameters: dict[str, Any] = Field(default_factory=dict)
    earlyStopping: bool = False
    earlyStoppingRounds: int = Field(default=20, ge=1)
    validationFraction: float = Field(default=0.2, gt=0, lt=0.5)


class EditorSettings(Contract):
    mode: Literal['single', 'baseline', 'multi-run', 'hpo'] = 'single'
    parameter: str = ''
    values: list[Any] = Field(default_factory=list)
    hpo: dict[str, Any] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class DraftInput(PipelineInput):
    editor: EditorSettings = Field(default_factory=EditorSettings)


class BaseExperimentsInput(CommonPipelineInput):
    pass


class MultiRunInput(Contract):
    configuration: PipelineInput
    parameter: str = Field(min_length=1)
    values: list[Any] = Field(min_length=2)

    @model_validator(mode='after')
    def distinct_values(self):
        for index, value in enumerate(self.values):
            if value in self.values[:index]:
                raise ValueError('Multi-run values must be distinct')
        return self


class ComparisonInput(Contract):
    referenceId: str
    candidateId: str


class SearchInput(Contract):
    parameterGrid: dict[str, list[Any]] = Field(min_length=1)
    searchType: Literal['grid', 'random'] = 'grid'
    numSamples: int | None = Field(default=None, ge=1, le=256, strict=True)
    randomSeed: int = Field(default=0, ge=0, le=4294967295, strict=True)
    primaryMetric: str | None = None


class HpoInput(SearchInput):
    configuration: PipelineInput


class ManualAlgorithmInput(Contract):
    id: str = Field(min_length=1)
    kind: Literal['manual'] = 'manual'
    modelAlgorithm: str
    hyperparameters: dict[str, Any] = Field(default_factory=dict)
    baselinePresetId: str | None = None
    search: SearchInput | None = None


class BaselineBatteryInput(Contract):
    id: str = Field(min_length=1)
    kind: Literal['baseline']


class ExecutionOptions(Contract):
    autoUpdateBest: bool = False
    earlyStopping: bool = False


class BestExperimentInput(Contract):
    experimentId: str


class ExperimentBatchInput(Contract):
    executionOptions: ExecutionOptions = Field(default_factory=ExecutionOptions)
    common: CommonPipelineInput
    algorithms: list[ManualAlgorithmInput | BaselineBatteryInput] = Field(
        min_length=1, max_length=256
    )
    targetTransforms: list[str | None] = Field(default_factory=list, max_length=6)

    @model_validator(mode='after')
    def unique_sources(self):
        if len({item.id for item in self.algorithms}) != len(self.algorithms):
            raise ValueError('Algorithm configuration IDs must be unique')
        if sum(item.kind == 'baseline' for item in self.algorithms) > 1:
            raise ValueError('The baseline battery can be added only once')
        if len(set(self.targetTransforms)) != len(self.targetTransforms):
            raise ValueError('Target alternatives must be distinct')
        if self.common.targetTransform or self.common.classificationThreshold != 0.5:
            raise ValueError(
                'Batch targets belong in targetTransforms; threshold is 0.5'
            )
        return self


class FeatureImportanceInput(Contract):
    experimentId: str
    nIters: int = Field(default=5, ge=1, le=100, strict=True)


class TestDatasetInput(Contract):
    readMode: Literal['latest', 'all'] = 'latest'
    datasetId: str
    datasetSelection: DatasetSelection | None = None


class TestEvaluationInput(Contract):
    experimentId: str
