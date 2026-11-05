"""Runs inside the isolated installer, with only its candidate prefix mounted."""

import subprocess
import sys
from pathlib import Path

prefix, *packages = sys.argv[1:]
subprocess.run(
    [
        '/opt/conda/bin/conda',
        'create',
        '--offline',
        '--yes',
        '--clone',
        '/opt/base',
        '--prefix',
        prefix,
    ],
    check=True,
)
python = str(Path(prefix) / 'bin/python')
if packages:
    subprocess.run(
        [
            python,
            '-m',
            'pip',
            'install',
            '--no-cache-dir',
            '--no-index',
            '--find-links',
            prefix + '/wheels',
            '--constraint',
            '/opt/studio/base-requirements.txt',
            *packages,
        ],
        check=True,
    )
subprocess.run([python, '-m', 'pip', 'check'], check=True)
subprocess.run(
    [
        python,
        '-c',
        'import empml, ipykernel, polars, pandas; import sys; assert sys.version_info[:2] == (3, 12)',
    ],
    check=True,
)
result = subprocess.check_output([python, '-m', 'pip', 'list', '--format=json'])
(Path(prefix) / 'studio-packages.json').write_bytes(result)
