"""Decorative ETL geometry: never part of the executable graph."""

from typing import Literal

from pydantic import Field, model_validator
from studio.knowledge_schemas import Connection, Contract, Identifier, Point, Shape


class NodeAssociation(Contract):
    nodeId: Identifier
    offset: Point


class AnnotationShape(Shape):
    kind: Literal['text', 'circle', 'rectangle', 'diamond', 'bracket', 'brace']
    association: NodeAssociation | None = None


class AnnotationAttachment(Contract):
    kind: Literal['node', 'shape']
    id: Identifier
    port: Literal['top', 'right', 'bottom', 'left']


class AnnotationConnection(Connection):
    start: Point | AnnotationAttachment
    end: Point | AnnotationAttachment
    # Offset from the endpoint midpoint, independent of node layout.
    control: Point


class EtlAnnotations(Contract):
    shapes: list[AnnotationShape] = Field(default_factory=list, max_length=2000)
    connections: list[AnnotationConnection] = Field(
        default_factory=list, max_length=4000
    )

    @model_validator(mode='after')
    def unique_ids(self):
        ids = [item.id for item in [*self.shapes, *self.connections]]
        if len(set(ids)) != len(ids):
            raise ValueError('Annotation IDs must be unique')
        return self

    def validate_references(self, node_ids, edge_ids):
        self.validate_canvas_ids(node_ids, edge_ids)
        shapes = {shape.id: shape for shape in self.shapes}
        for shape in self.shapes:
            if shape.association and shape.association.nodeId not in node_ids:
                raise ValueError('Invalid annotation node association')
        for connection in self.connections:
            for endpoint in (connection.start, connection.end):
                if not isinstance(endpoint, AnnotationAttachment):
                    continue
                valid = valid_endpoint(endpoint, node_ids, shapes)
                if not valid:
                    raise ValueError('Invalid annotation endpoint reference')

    def validate_canvas_ids(self, node_ids, edge_ids):
        shape_ids = {shape.id for shape in self.shapes}
        connection_ids = {edge.id for edge in self.connections}
        anchors = {
            f'anchor:{edge.id}:{part}'
            for edge in self.connections
            for part in ('start', 'end')
        }
        references = {f'etl-reference:{identifier}' for identifier in node_ids}
        if (
            shape_ids & node_ids
            or connection_ids & edge_ids
            or anchors & (node_ids | shape_ids)
            or references & shape_ids
        ):
            raise ValueError('Annotation IDs conflict with canvas elements')


def valid_endpoint(endpoint, node_ids, shapes):
    if endpoint.kind == 'node':
        return endpoint.id in node_ids
    shape = shapes.get(endpoint.id)
    return shape and shape.kind in {'circle', 'rectangle', 'diamond'}
