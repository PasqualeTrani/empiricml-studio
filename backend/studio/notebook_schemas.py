"""Notebook chart configuration contracts, independent of execution."""

from typing import Literal

from pydantic import Field, model_validator
from studio.etl_schemas import EtlDefinition
from studio.knowledge_schemas import Contract


class PivotMeasure(Contract):
    column: str | None = None
    aggregate: Literal['count', 'sum', 'mean', 'min', 'max'] = 'count'

    @model_validator(mode='after')
    def selected_measure(self):
        if self.aggregate != 'count' and self.column is None:
            raise ValueError('Select a numeric pivot measure')
        return self


class ChartConfiguration(Contract):
    kind: Literal['trend', 'bar', 'scatter', 'histogram', 'table', 'pivot']
    title: str = Field(default='Grafico', max_length=240)
    x: str | None = None
    y: list[str] = Field(default_factory=list, max_length=100)
    group: str | None = None
    columns: list[str] = Field(default_factory=list)
    bins: int = Field(default=20, strict=True, ge=1, le=100)

    rowDimensions: list[str] = Field(default_factory=list, max_length=20)
    columnDimensions: list[str] = Field(default_factory=list, max_length=20)
    measures: list[PivotMeasure] = Field(default_factory=list, max_length=100)

    @model_validator(mode='after')
    def selections(self):
        if self.kind == 'pivot':
            dimensions = self.rowDimensions + self.columnDimensions
            if len(set(dimensions)) != len(dimensions) or not self.measures:
                raise ValueError(
                    'Select distinct pivot dimensions and at least one measure'
                )
        elif self.kind == 'table':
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


class TableFilter(Contract):
    column: str
    operator: Literal['eq', 'ne', 'contains', 'gt', 'gte', 'lt', 'lte', 'isNull'] = 'eq'
    value: str | int | float | bool | None = None


class TableSort(Contract):
    column: str
    descending: bool = False


class NotebookQuery(Contract):
    mode: Literal['rows', 'pivot', 'cell'] = 'rows'
    offset: int = Field(default=0, strict=True, ge=0)
    limit: int = Field(default=200, strict=True, ge=1, le=200)
    columnOffset: int = Field(default=0, strict=True, ge=0)
    columnLimit: int = Field(default=20, strict=True, ge=1, le=20)
    filters: list[TableFilter] = Field(default_factory=list, max_length=50)
    sort: list[TableSort] = Field(default_factory=list, max_length=20)
    path: list[str | int | float | bool | None] = Field(
        default_factory=list, max_length=20
    )
    columnPath: list[str | int | float | bool | None] | None = None
    rowId: int | None = Field(default=None, strict=True, ge=0)
    column: str | None = None
