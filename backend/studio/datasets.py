"""Bounded uploads stored under internal IDs, never client-provided paths."""

import csv
import json
import os
from pathlib import Path
from uuid import uuid4

import polars as pl
from fastapi import HTTPException
from studio.db import DATA_DIR, insert
from studio.validation import ROW_ID

MAX_UPLOAD_BYTES = int(os.environ.get('MAX_UPLOAD_BYTES', 256 * 1024 * 1024))


async def upload_dataset(db, file, separator):
    identifier = uuid4().hex
    directory = DATA_DIR / 'datasets'
    directory.mkdir(exist_ok=True)
    temporary = directory / f'{identifier}.upload'
    destination = None
    try:
        await write_bounded_upload(file, temporary)
        frame, separator = parse_upload(temporary, file.filename, separator)
        if not frame.height or not frame.width:
            raise ValueError('Dataset is empty')
        if ROW_ID in frame.columns:
            raise ValueError(f'{ROW_ID} is reserved')
        payload = insert(
            db,
            'dataset',
            {
                'name': file.filename,
                'rows': frame.height,
                'columns': [
                    {'name': n, 'type': str(t)} for n, t in frame.schema.items()
                ],
                'preview': json.loads(frame.head(20).write_json()),
                'separator': separator,
            },
        )
        destination = directory / f'{payload["id"]}.parquet'
        frame.write_parquet(destination)
        return payload
    except HTTPException:
        raise
    except Exception as error:
        if destination:
            destination.unlink(missing_ok=True)
        raise HTTPException(422, str(error)) from error
    finally:
        temporary.unlink(missing_ok=True)
        await file.close()


async def write_bounded_upload(file, path):
    size = 0
    with path.open('wb') as output:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                raise HTTPException(413, 'Upload exceeds the configured size limit')
            output.write(chunk)


def detect_separator(path):
    with path.open(encoding='utf-8-sig') as source:
        sample = source.read(65536)
    try:
        return csv.Sniffer().sniff(sample, delimiters=',;\t|').delimiter
    except csv.Error:
        return ','


def parse_upload(path, filename, separator):
    extension = Path(filename or '').suffix.lower()
    if extension == '.parquet':
        return pl.read_parquet(path), None
    if extension != '.csv':
        raise ValueError('Only CSV and Parquet files are supported')
    separator = separator or detect_separator(path)
    if len(separator.encode()) != 1:
        raise ValueError('CSV separator must be one byte')
    return pl.read_csv(
        path, separator=separator, infer_schema_length=None, try_parse_dates=True
    ), separator
