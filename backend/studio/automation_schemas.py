"""Validated public automation commands and persisted execution contracts."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CronInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    cron: str = Field(max_length=200)
    timezone: str = Field(max_length=100)


class ScheduleInput(CronInput):
    revision: int = Field(ge=0)
    paused: bool = True


class LaunchInput(BaseModel):
    requestId: str = Field(min_length=8, max_length=100)


class DeploymentInput(LaunchInput):
    name: str = Field(min_length=3, max_length=160)
    experimentId: str
    trainingEtlId: str
    inferenceEtlId: str
    trainingSchedule: CronInput
    inferenceSchedule: CronInput


class DependencyNode(BaseModel):
    key: str
    kind: Literal['source', 'etl', 'inference', 'training']
    resourceId: str
    dependencies: list[str] = Field(default_factory=list)
    configuration: dict
    modelId: str | None = None


class RemovalInput(BaseModel):
    action: Literal['archive', 'delete']
    impactToken: str


class VersioningInput(BaseModel):
    enabled: bool
    confirmHistoryRemoval: bool = False


class DeploymentPreviewInput(BaseModel):
    experimentId: str
    trainingEtlId: str
    inferenceEtlId: str
