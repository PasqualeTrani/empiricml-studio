"""Notebook chart configuration contracts, independent of execution."""

from typing import Literal

from pydantic import Field, model_validator
from studio.etl_schemas import EtlDefinition
from studio.knowledge_schemas import Contract


class ChartConfiguration(Contract):
    kind: Literal['trend', 'bar', 'scatter', 'histogram', 'table']
    title: str = Field(default='Grafico', max_length=240)
    x: str | None = None
    y: list[str] = Field(default_factory=list, max_length=20)
    group: str | None = None
    columns: list[str] = Field(default_factory=list)
    bins: int = Field(default=20, strict=True, ge=1, le=100)

    @model_validator(mode='after')
    def selections(self):
        if self.kind == 'table':
            if not self.columns or len(set(self.columns)) != len(self.columns):
                raise ValueError('Select distinct table columns')
        elif self.x is None:
            raise ValueError('Select an X column')
        elif self.kind != 'histogram' and (
            not self.y or len(set(self.y)) != len(self.y)
        ):
            raise ValueError('Select distinct Y measures')
        return self


class ChartSubmission(Contract):
    definition: EtlDefinition
    chart: ChartConfiguration


class NotebookPreview(Contract):
    definition: EtlDefinition
    nodeId: str
