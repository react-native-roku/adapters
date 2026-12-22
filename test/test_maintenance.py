import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from scripts import maintain, updates


class MaintenanceTest(unittest.TestCase):
    def test_only_mature_releases_in_the_supported_minor(self):
        dates = {"1.2.0": "01", "1.2.9": "02", "1.2.10": "03", "1.2.11": "04",
                 "1.2.12": "19", "1.2.13-rc.0": "05", "1.3.0": "06", "2.0.0": "06"}
        history = {"versions": {v: {} for v in dates},
                   "time": {v: f"2026-12-{day}T12:00:00Z" for v, day in dates.items()}}
        history["versions"]["1.2.11"]["deprecated"] = "avoid"
        now = datetime(2026, 12, 21, tzinfo=timezone.utc)
        self.assertEqual(updates.eligible_patch(history, "1.2.0", now), "1.2.10")
        self.assertIsNone(updates.eligible_patch(history, "1.2.10", now))

    def test_no_work_means_no_install_or_stale_patch(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "scan", return_value=([], [])), patch.object(maintain, "validate") as run, \
                patch("builtins.print"), patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            output = Path(directory)
            (output / "review.patch").write_text("old")
            maintain.main()
            self.assertFalse((output / "review.patch").exists())
            self.assertIn("No patch", (output / "summary.md").read_text())
            run.assert_not_called()

    def test_failed_validation_cannot_offer_an_update(self):
        row = dict(name="expo", base="58.1.1", target="58.1.999", companion=True, integrity="test")
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "scan", return_value=([row], [row])), \
                patch.object(maintain, "validate", side_effect=subprocess.CalledProcessError(1, "audit")), \
                patch("builtins.print"), patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            with self.assertRaises(subprocess.CalledProcessError):
                maintain.main()
            self.assertFalse((Path(directory) / "review.patch").exists())
            self.assertIn("failed", (Path(directory) / "summary.md").read_text())

    def test_validation_is_isolated_and_only_returns_matrix_and_locks(self):
        matrix = json.loads((maintain.ROOT / maintain.MATRIX).read_text())
        matrix["candidate"]["expo"]["version"] = "58.1.999"
        calls = []

        def record(args, cwd, **kwargs):
            self.assertNotEqual(cwd, maintain.ROOT)
            calls.append(args)
            if "lock" in args:
                for file in maintain.FILES[1:]:
                    (cwd / file).write_text("new graph\n")

        diff = maintain.validate(matrix, record)
        self.assertEqual([x[6:] for x in diff.splitlines() if x.startswith("+++ b/")], maintain.FILES)
        self.assertEqual([a[2:] for a in calls if a[0] == "node"],
                         [("lock", "candidate"), ("audit", "candidate"),
                          ("check", "candidate", "rn"), ("check", "candidate", "tv")])
        self.assertNotIn("58.1.999", (maintain.ROOT / maintain.MATRIX).read_text())
