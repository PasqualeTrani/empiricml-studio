"""Five-field cron evaluated in local wall time, with explicit DST policy."""

import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from croniter import croniter


def canonical(expression, zone):
    fields = expression.split()
    if len(fields) != 5 or any(
        not re.fullmatch(
            r'(?:\*|\d+(?:-\d+)?)(?:/\d+)?(?:,(?:\*|\d+(?:-\d+)?)(?:/\d+)?)*', field
        )
        for field in fields
    ):
        raise ValueError('Use five numeric cron fields with lists, ranges and steps')
    result = ' '.join(fields)
    if not croniter.is_valid(result):
        raise ValueError('Invalid cron expression')
    try:
        ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError('Select a valid IANA time zone') from None
    return result


def occurrences(expression, zone, after, count=5):
    expression = canonical(expression, zone)
    if after.tzinfo is None:
        raise ValueError('The reference time must include a timezone')
    tz = ZoneInfo(zone)
    # Naive iteration avoids croniter's timezone-dependent DST normalization.
    iterator = croniter(
        expression, after.astimezone(tz).replace(tzinfo=None), day_or=True
    )
    result = []
    while len(result) < count:
        local = iterator.get_next(datetime)
        instant = local.replace(tzinfo=tz, fold=0).astimezone(timezone.utc)
        if instant.astimezone(tz).replace(tzinfo=None) != local or instant <= after:
            continue
        result.append(instant)
    return result
