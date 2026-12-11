# Tuning set

## Rule (written before the list was generated)

1. Pool: `evidence/dataset/tuning-pool-pre-july.txt` (verified pre-July IDs; comment lines skipped).
2. Remove every ID in `excluded-tasks.txt`, every held-out ID in `tasks/heldout.txt`, and **every task of a held-out repository**
   (same `owner__repo` prefix, whatever the task number or `_interface` suffix).
3. Sort the rest, shuffle with `random.Random(20261212)` (seed recorded here and in the script), take the first **20**.
   The remaining IDs, in that order, are the replacement list (`tasks/tuning-replacements.txt`).
4. The owner runs `oracle` on each listed task. A task whose oracle fails is replaced by the next ID in the replacement list,
   once, before any tuning run, and the swap is committed with the reason. Never replace after seeing a model result.
5. Regenerate with `python3 scripts/select_tuning.py` (deterministic; `--check` verifies the committed files).

Held-out tasks and repositories are never in the tuning set (`scripts/test_run_scripts.py` checks it). This file and
`tasks/tuning.txt` are committed before the first tuning run (`git log` shows the order).

## Files

`tasks/tuning.txt` (20 IDs) · `tasks/tuning-replacements.txt` · `scripts/select_tuning.py`
