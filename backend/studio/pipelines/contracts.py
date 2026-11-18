"""Single fixed model definitions, independent of evaluation protocols."""

from typing import Literal

from pydantic import Field, model_validator
from studio.dataset_settings import DatasetSettings
from studio.schemas import PipelineInput


class PipelineDefinition(DatasetSettings):
    name: str = Field(min_length=1, max_length=200)
    description: str = ''
    projectDatasetId: str
    targetVariable: str = Field(min_length=1)
    problem: Literal['regression', 'binary']
    configuration: PipelineInput
    revision: int | None = None
    launch: bool = False
    sourceExperimentId: str | None = None

    @model_validator(mode='after')
    def full_training(self):
        if self.configuration.earlyStopping:
            raise ValueError(
                'Pipeline training uses the entire snapshot without early stopping'
            )
        if self.problem == 'binary' and self.configuration.targetTransform:
            raise ValueError('Target transforms require regression')
        return self
