"""Native model defaults may contain NaN; JSON represents those as null."""

import math
from datetime import datetime, timezone


def json_safe(value):
    if isinstance(value, datetime):
        return (
            value.replace(tzinfo=value.tzinfo or timezone.utc)
            .astimezone(timezone.utc)
            .isoformat()
        )
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(item) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return (
        value
        if value is None or isinstance(value, (str, bool, int, float))
        else str(value)
    )


def dataframe_table(frame):
    return {
        'columns': [
            {'name': name, 'type': str(dtype)} for name, dtype in frame.schema.items()
        ],
        'rows': json_safe(frame.to_dicts()),
    }
