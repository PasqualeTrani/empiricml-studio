"""Project-scoped immutable source uploads and confined filesystem resolution."""

from pathlib import Path
from uuid import uuid4

from studio.datasets import write_bounded_upload
from studio.db import DATA_DIR, insert
from studio.records import require


def source_path(project_id, relative):
    root = (DATA_DIR / 'sources' / project_id).resolve()
    path = (root / relative).resolve()
    if not relative or not path.is_relative_to(root) or not path.is_file():
        raise ValueError('Select an existing source file from this project')
    return path


async def upload_source(db, project_id, file):
    path = None
    try:
        require(db, project_id, 'project')
        path = upload_path(project_id, file.filename)
        await write_bounded_upload(file, path)
        return insert(
            db,
            'source-file',
            {
                'projectId': project_id,
                'name': Path(file.filename).name,
                'path': path.name,
                'size': path.stat().st_size,
            },
            project_id,
        )
    except Exception:
        if path:
            path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()


def upload_path(project_id, filename):
    extension = Path(filename or '').suffix.lower()
    if extension not in {'.csv', '.parquet', '.xlsx', '.xls', '.sqlite', '.db'}:
        raise ValueError('Source must be CSV, Parquet, Excel or SQLite')
    path = DATA_DIR / 'sources' / project_id / (uuid4().hex + extension)
    path.parent.mkdir(parents=True, exist_ok=True)
    return path
