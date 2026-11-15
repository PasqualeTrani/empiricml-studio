"""Validated partition and UTC scheduling contracts shared by producers."""

from datetime import datetime, timezone
from typing import Literal

from pydantic import Field, model_validator
from studio.schemas import Contract
from studio.schemas import DatasetSelection as DatasetSelection


class DatasetSettings(Contract):
    partitionMode: Literal['none', 'version', 'time'] = 'none'
    granularity: Literal['year', 'month', 'day', 'hour', 'minute'] = 'day'
    cron: str | None = Field(default=None, max_length=100)

    @model_validator(mode='after')
    def valid_schedule(self):
        if self.cron is not None:
            self.cron = ' '.join(self.cron.split())
            next_run(self.cron)
        return self


def next_run(expression, after=None):
    from croniter import croniter

    if len(expression.split()) != 5 or any(
        field.upper().startswith(('H', 'R')) or '?' in field
        for field in expression.split()
    ):
        raise ValueError('Use a deterministic five-field UTC cron expression')
    try:
        return (
            croniter(expression, after or datetime.now(timezone.utc))
            .get_next(datetime)
            .isoformat()
        )
    except (ValueError, KeyError) as error:
        raise ValueError('Invalid five-field UTC cron expression') from error


def settings(data):
    return DatasetSettings(**data.get('datasetSettings', {})).model_dump()
