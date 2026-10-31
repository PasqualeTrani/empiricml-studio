"""Versioned ETL graph and connector contracts, including incomplete drafts."""

from typing import Any, Literal

from pydantic import Field, model_validator
from studio.etl_annotations import EtlAnnotations
from studio.schemas import Contract, ProjectInput

ConnectorKind = Literal[
    'local',
    'sql',
    'postgresql',
    'mysql',
    'sqlserver',
    'sqlite',
    'oracle',
    'redshift',
    'bigquery',
    'snowflake',
    'databricks',
    's3',
]


class ConnectorInput(ProjectInput):
    kind: ConnectorKind
    configuration: dict[str, str] = Field(default_factory=dict)
    secrets: dict[str, str] = Field(default_factory=dict)


class FileExtract(Contract):
    directoryId: str | None = None
    path: str = Field(min_length=1)
    format: Literal['csv', 'parquet', 'excel']
    separator: str = Field(default=',', min_length=1, max_length=1)
    sheet: str | None = None
    header: bool = True
    skipRows: int = Field(default=0, ge=0)


class SqlExtract(Contract):
    query: str = Field(min_length=1)


class Position(Contract):
    x: float = 0
    y: float = 0


class EtlNode(Contract):
    id: str = Field(min_length=1, max_length=100)
    operation: str
    label: str = ''
    configured: bool = True
    parameters: dict[str, Any] = Field(default_factory=dict)
    position: Position = Field(default_factory=Position)

    @model_validator(mode='after')
    def extract_contract(self):
        if self.operation == 'extract' and set(self.parameters) - {'datasetId'}:
            raise ValueError('Extract accepts only datasetId')
        return self


class EtlEdge(Contract):
    id: str
    source: str
    target: str
    port: Literal['input', 'left', 'right'] = 'input'


class EtlDefinition(Contract):
    version: Literal[2] = 2
    nodes: list[EtlNode] = Field(default_factory=list, max_length=200)
    edges: list[EtlEdge] = Field(default_factory=list, max_length=500)
    output: str | None = None
    annotations: EtlAnnotations | None = None

    @model_validator(mode='after')
    def unique_ids(self):
        if self.annotations is not None:
            self.annotations.validate_references(
                {node.id for node in self.nodes}, {edge.id for edge in self.edges}
            )
        for items in [self.nodes, self.edges]:
            if len({item.id for item in items}) != len(items):
                raise ValueError('Graph IDs must be unique')
        return self


class EtlInput(ProjectInput):
    definition: EtlDefinition = Field(default_factory=EtlDefinition)


class EtlSubmission(Contract):
    etl: EtlInput
    nodeId: str | None = None
