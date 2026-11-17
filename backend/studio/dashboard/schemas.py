"""Application configuration, independent of the chart rendering library."""

from typing import Literal

from pydantic import Field, model_validator
from studio.schemas import Contract

Aggregation = Literal[
    'rows', 'count', 'distinct', 'sum', 'mean', 'min', 'max', 'median', 'std'
]
Kind = Literal[
    'bar',
    'line',
    'area',
    'pie',
    'donut',
    'scatter',
    'histogram',
    'box',
    'heatmap',
    'correlation',
    'kpi',
    'table',
    'pivot',
    'text',
    'image',
    'separator',
    'filter',
]


class Filter(Contract):
    datasetId: str
    column: str
    op: Literal['in', 'contains', 'range', 'missing', 'present']
    upperInclusive: bool = True
    values: list[str | float | bool | None] = Field(
        default_factory=list, max_length=1000
    )


class Formula(Contract):
    datasetId: str
    name: str = Field(min_length=1, max_length=100)
    expression: str = Field(min_length=1, max_length=2000)
    kind: Literal['row', 'aggregate'] = 'row'


class Measure(Contract):
    column: str = ''
    aggregation: Aggregation = 'rows'


class Query(Contract):
    dimensions: list[str] = Field(default_factory=list, max_length=8)
    measures: list[Measure] = Field(default_factory=list, max_length=8)
    columns: list[str] = Field(default_factory=list, max_length=50)
    x: str = ''
    y: str = ''
    series: str = ''
    bins: int = Field(default=20, ge=2, le=100)
    sort: str = ''
    descending: bool = False
    search: str = Field(default='', max_length=200)
    offset: int = Field(default=0, ge=0, le=10000000)
    target: float | None = Field(default=None, allow_inf_nan=False)
    direction: Literal['up', 'down'] = 'up'
    dateColumn: str = ''
    interval: list[str] = Field(default_factory=list, max_length=2)


class Layout(Contract):
    x: int = Field(default=0, ge=0, le=23)
    y: int = Field(default=0, ge=0, le=10000)
    w: int = Field(default=8, ge=2, le=24)
    h: int = Field(default=10, ge=2, le=1000)


class FilterConfiguration(Contract):
    display: Literal['dropdown', 'buttons'] = 'dropdown'
    column: str = ''
    op: Literal['in', 'contains', 'range', 'missing', 'present'] = 'in'


class Item(Contract):
    id: str = Field(min_length=1, max_length=100)
    kind: Kind
    title: str = Field(default='', max_length=200)
    datasetId: str = ''
    layout: Layout = Field(default_factory=Layout)
    query: Query = Field(default_factory=Query)
    filters: list[Filter] = Field(default_factory=list, max_length=50)
    markdown: str = Field(default='', max_length=50000)
    textFormat: Literal['plain', 'markdown'] = 'markdown'
    filter: FilterConfiguration | None = None
    assetId: str = ''
    color: str = Field(default='#2dd4bf', pattern=r'^#[0-9a-fA-F]{6}$')
    decimals: int = Field(default=2, ge=0, le=8)


class Page(Contract):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=200)
    width: int = Field(default=1280, ge=400, le=4000)
    height: int = Field(default=720, ge=200, le=6000)
    scroll: bool = False
    items: list[Item] = Field(default_factory=list, max_length=100)
    filters: list[Filter] = Field(default_factory=list, max_length=50)

    @model_validator(mode='after')
    def geometry(self):
        for index, item in enumerate(self.items):
            a = item.layout
            if a.x + a.w > 24 or (not self.scroll and (a.y + a.h) * 20 > self.height):
                raise ValueError('Element lies outside the page')
            for other in self.items[:index]:
                b = other.layout
                if (
                    a.x < b.x + b.w
                    and b.x < a.x + a.w
                    and a.y < b.y + b.h
                    and b.y < a.y + a.h
                ):
                    raise ValueError('Elements cannot overlap')
        return self


class Definition(Contract):
    readModes: dict[str, Literal['latest', 'all']] = Field(default_factory=dict)
    version: Literal[1] = 1
    datasetIds: list[str] = Field(min_length=1, max_length=30)
    pages: list[Page] = Field(min_length=1, max_length=30)
    formulas: list[Formula] = Field(default_factory=list, max_length=100)
    filters: list[Filter] = Field(default_factory=list, max_length=50)

    @model_validator(mode='after')
    def references(self):
        ids = [page.id for page in self.pages]
        ids.extend(item.id for page in self.pages for item in page.items)
        if len(ids) != len(set(ids)) or len(self.datasetIds) != len(
            set(self.datasetIds)
        ):
            raise ValueError('Identifiers must be unique')
        references = [f.datasetId for f in self.formulas + self.filters]
        for page in self.pages:
            references.extend(f.datasetId for f in page.filters)
            for item in page.items:
                if item.datasetId:
                    references.append(item.datasetId)
                references.extend(f.datasetId for f in item.filters)
        if set(references) - set(self.datasetIds):
            raise ValueError('Dataset is still used by an element, formula or filter')
        return self


class Create(Contract):
    description: str = Field(default='', max_length=2000)
    title: str = Field(min_length=1, max_length=200)
    datasetIds: list[str] = Field(min_length=1, max_length=30)


class Save(Contract):
    description: str = Field(default='', max_length=2000)
    title: str = Field(min_length=1, max_length=200)
    draft: Definition
    revision: int = Field(ge=1)
    mutationId: str = Field(min_length=1, max_length=100)


class Publish(Contract):
    revision: int = Field(ge=1)
    mutationId: str = Field(min_length=1, max_length=100)


class Copy(Contract):
    description: str = Field(default='', max_length=2000)
    title: str = Field(min_length=1, max_length=200)
    definition: Definition


class Selection(Contract):
    sourceId: str
    filter: Filter


class Batch(Contract):
    definition: Definition
    pageId: str
    versions: dict[str, str]
    selections: list[Selection] = Field(default_factory=list, max_length=100)
    filters: list[Filter] = Field(default_factory=list, max_length=50)
    detailId: str = ''
    offset: int = Field(default=0, ge=0, le=10000000)
    validateOnly: bool = False


class FilterValues(Contract):
    definition: Definition
    pageId: str
    versions: dict[str, str]
    itemId: str
    search: str = Field(default='', max_length=200)
    offset: int = Field(default=0, ge=0, le=10000000)
