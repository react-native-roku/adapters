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
                patch.object(maintain, "check_registry", return_value=[]), \
                patch.object(maintain, "scan", return_value=([], [])), patch.object(maintain, "validate") as run, \
                patch("builtins.print"), patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            output = Path(directory)
            (output / "review.patch").write_text("old")
            (output / "ownership.json").write_text("stale")
            maintain.main()
            self.assertIn("Companion maintenance", (output / "summary.md").read_text())
            inventory = json.loads((output / "ownership.json").read_text())["current"]
            self.assertIn("expo-router", inventory["rows"])
            self.assertIn("react-native-css-interop", inventory["exceptions"])
            self.assertFalse((output / "review.patch").exists())
            self.assertIn("No patch", (output / "summary.md").read_text())
            run.assert_not_called()

    def test_failed_validation_cannot_offer_an_update(self):
        row = dict(name="expo", base="58.1.1", target="58.1.999", companion=True, integrity="test")
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "check_registry", return_value=[]), \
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

        with patch.object(maintain, "require_clean_checkout") as clean:
            diff = maintain.validate(matrix, record)
            clean.assert_called_once_with()
        self.assertEqual([x[6:] for x in diff.splitlines() if x.startswith("+++ b/")], maintain.FILES)
        self.assertEqual([a[2:] for a in calls if a[0] == "node"],
                         [("lock", "candidate"), ("audit", "candidate"),
                          ("check", "candidate", "rn"), ("check", "candidate", "tv")])
        self.assertNotIn("58.1.999", (maintain.ROOT / maintain.MATRIX).read_text())

    def test_expanded_scanner_includes_all_optional_peers_only_when_selected(self):
        def compare(pair, current):
            name, _ = pair
            return dict(name=name, group="group", companion=name in updates.LIBRARIES, pin=current)
        with patch.object(updates, "compare", side_effect=compare), \
                patch.object(updates, "patch_candidate", side_effect=lambda row, matrix: row):
            _, default = updates.scan({})
            _, expanded = updates.scan({}, expanded=True)
        self.assertTrue(next(row["pin"] for row in default if row["name"] == "expo"))
        self.assertTrue(next(row["pin"] for row in expanded if row["name"] == "react-native-svg"))
        self.assertEqual(len(default), 13)
        self.assertEqual(len(expanded), 22)
        self.assertEqual(set(updates.PACKAGES) - {row["name"] for row in expanded},
                         {"react-native-css-interop", "react-native-reanimated", "react-native-worklets"})

    def test_older_eligible_development_patch_retains_companion_classification(self):
        row = dict(name="react-native-svg", base="15.16.0", target="16.0.0", companion=True)
        history = {"versions": {"15.16.2": {"dist": {"integrity": "digest"}}}}
        with patch.object(updates, "download", return_value=json.dumps(history)), \
                patch.object(updates, "eligible_patch", return_value="15.16.2"), \
                patch.object(updates, "compare", return_value=dict(row, target="15.16.2",
                                                                  companion=False, integrity="digest")):
            candidate = updates.patch_candidate(row, {"candidate": {}})
        self.assertTrue(candidate["companion"])
        self.assertEqual(candidate["target"], "15.16.2")
