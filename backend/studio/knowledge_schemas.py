"""Strict, versioned Knowledge payloads, independent of canvas internals."""

from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

Color = Literal[
    '#EBD4CB', '#CA827B', '#D17A90', '#8DA0B9', '#9BB8A5', '#D8BC8A', '#B2A3CC'
]
Number = Annotated[float, Field(strict=True, allow_inf_nan=False)]
StrictBool = Annotated[bool, Field(strict=True)]
Identifier = Annotated[str, Field(min_length=1, max_length=128)]


def require_integer(value):
    if type(value) is not int:
        raise ValueError('Expected an integer, not a boolean or coerced value')
    return value


class Contract(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Point(Contract):
    x: Number
    y: Number


class Attachment(Contract):
    shapeId: Identifier
    port: Literal['top', 'right', 'bottom', 'left']


class Shape(Contract):
    id: Identifier
    kind: Literal['text', 'circle', 'rectangle', 'diamond', 'bracket', 'brace', 'image']
    x: Number
    y: Number
    width: Annotated[Number, Field(gt=0)]
    height: Annotated[Number, Field(gt=0)]
    assetId: Identifier | None = None
    # Legacy ordinary shapes and ETL annotations serialized this null field.
    snapshotId: None = Field(default=None, exclude=True)
    text: str = ''
    color: Color = '#EBD4CB'
    bold: StrictBool = False
    italic: StrictBool = False
    strikethrough: StrictBool = False
    orientation: Annotated[
        Literal[0, 90, 180, 270], BeforeValidator(require_integer)
    ] = 0

    @model_validator(mode='after')
    def circle_dimensions(self):
        if (self.kind == 'image') != (self.assetId is not None):
            raise ValueError('Only images require an asset reference')
        if self.kind == 'circle' and self.width != self.height:
            raise ValueError('Circles require equal width and height')
        return self


class Connection(Contract):
    id: Identifier
    kind: Literal['arrow', 'curved-arrow', 'line', 'curved-line']
    start: Point | Attachment
    end: Point | Attachment
    control: Point
    color: Color = '#EBD4CB'


class DiagramDefinition(Contract):
    version: Annotated[Literal[1, 2, 3], BeforeValidator(require_integer)] = 1
    shapes: list[Shape] = Field(default_factory=list, max_length=2000)
    connections: list[Connection] = Field(default_factory=list, max_length=4000)

    @model_validator(mode='after')
    def references(self):
        if self.version != 3 and any(shape.kind == 'image' for shape in self.shapes):
            raise ValueError('Images require canvas version 3')
        shapes = {shape.id: shape for shape in self.shapes}
        ids = [item.id for item in [*self.shapes, *self.connections]]
        if len(set(ids)) != len(ids):
            raise ValueError('Element IDs must be unique')
        for connection in self.connections:
            for endpoint in (connection.start, connection.end):
                if isinstance(endpoint, Attachment):
                    shape = shapes.get(endpoint.shapeId)
                    if not shape or shape.kind not in {
                        'circle',
                        'rectangle',
                        'diamond',
                        'image',
                    }:
                        raise ValueError('Invalid attachment reference')
        return self


class DocumentInput(Contract):
    title: str = Field(min_length=1, max_length=240)
    markdown: str = Field(default='', max_length=2_000_000)


class DocumentUpdate(DocumentInput):
    revision: int = Field(strict=True, ge=1)


class DiagramInput(Contract):
    title: str = Field(min_length=1, max_length=240)
    definition: DiagramDefinition = Field(default_factory=DiagramDefinition)


class DiagramUpdate(DiagramInput):
    revision: int = Field(strict=True, ge=1)
