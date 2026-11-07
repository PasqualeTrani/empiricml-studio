"""Retry committed migration cleanup after crashes; never remove files before commit."""

import shutil

from studio.db import DATA_DIR, Record, session


def main():
    with session() as db:
        marker = db.get(Record, 'schema-eda-cleanup')
        if marker is None:
            return
        for name in ('notebooks', 'notebook-query-cache', 'notebook-jobs'):
            directory = DATA_DIR / name
            if directory.exists():
                shutil.rmtree(directory)
        for identifier in marker.data.get('jobIds', []):
            if not identifier.replace('-', '').isalnum():
                raise ValueError('Invalid retired job identifier')
            directory = DATA_DIR / 'etl-jobs' / identifier
            if directory.exists():
                shutil.rmtree(directory)
        db.delete(marker)


if __name__ == '__main__':
    main()
