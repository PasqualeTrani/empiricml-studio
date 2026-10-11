"""Restore an actual 0.2.2 checkpoint without rewriting historical metadata."""

import json
import shutil
from pathlib import Path

from studio.db import DATA_DIR
from studio.native_lab import checkpoint_values, restore_lab
from studio.serialization import dataframe_table


def test_restore_empiricml_022_checkpoint():
    fixture = Path(__file__).parent / 'fixtures' / 'empiricml022'
    lab = json.loads((fixture / 'laboratory.json').read_text())
    destination = DATA_DIR / 'artifacts' / lab['id'] / 'checkpoints'
    destination.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(
        fixture / 'checkpoint.pkl', destination / (lab['checkpoint'] + '.pkl')
    )
    native = restore_lab(lab)
    assert dataframe_table(native.results) == lab['results']
    historical = lab['experiments'][0]
    assert historical['result']['versions']['empiricml'] == '0.2.2'
    assert dataframe_table(native.results_details) == historical['result']['details']
    assert native.next_experiment_id == 2
    saved = checkpoint_values(native)
    restored = restore_lab({**lab, **saved})
    assert dataframe_table(restored.results) == lab['results']
    assert restored.experiment_ids == native.experiment_ids
