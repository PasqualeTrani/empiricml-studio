"""Data subprocesses must not initialize model libraries before doing ETL work."""

import json
import os
import subprocess
import sys


def test_data_worker_bootstrap_does_not_import_model_libraries(tmp_path):
    result = subprocess.run(
        [
            sys.executable,
            '-c',
            (
                'import json, sys; import studio.worker; '
                'print(json.dumps([name for name in '
                '("empml", "sklearn", "xgboost", "catboost") if name in sys.modules]))'
            ),
        ],
        env={**os.environ, 'DATA_DIR': str(tmp_path), 'STUDIO_WORKER_ROLE': 'data'},
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    assert json.loads(result.stdout) == []
