import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from scripts import operations, maintain


class OperationTest(unittest.TestCase):
    def report(self, bundler="metro"):
        rows = []
        for name in sorted(operations.TARGETS):
            row = {"name": name, "version": "1.0.0", "issues": [],
                   "operation": {"status": "passed", "cleanup": "passed"}}
            rows.append(dict(row, control=dict(row)))
        return {"meta": {"pair": {"version": "test"}, "bundler": bundler, "complete": True,
                         "operations": True}, "results": rows}

    def test_reports_must_match_both_arms_and_receipt(self):
        def check(data):
            return operations.inspect_report(data, "metro", {"version": "test"})

        self.assertEqual(check(self.report())[1], [])
        for change in [lambda d: d["results"].pop(),
                       lambda d: d["meta"].update(complete=False),
                       lambda d: d["meta"].update(pair={"version": "stale"}),
                       lambda d: d["results"][0]["control"].update(version="2.0.0"),
                       lambda d: d["results"][0].pop("control")]:
            data = self.report()
            change(data)
            with self.assertRaises((ValueError, KeyError)):
                check(data)

    def test_inconsistent_bundlers_or_missing_scan_cannot_reuse_a_pass(self):
        with tempfile.TemporaryDirectory() as directory, patch("builtins.print"):
            tmp = Path(directory)
            (tmp / "verified.json").write_text(json.dumps({"version": "test"}))

            def scan(command, **opts):
                folder = Path(next(x[6:] for x in command if x.startswith("--out=")))
                data = self.report(folder.name)
                if changed and folder.name == "metro":
                    data["results"][0]["version"] = data["results"][0]["control"]["version"] = "2.0.0"
                (folder / "results.json").write_text(json.dumps(data))
                return subprocess.CompletedProcess(command, 0)

            changed = False
            with patch.object(subprocess, "run", side_effect=scan):
                out = operations.run_operations(tmp, tmp, tmp)
                self.assertFalse(json.loads((out / "summary.json").read_text())["failures"])
                changed = True
                with self.assertRaisesRegex(ValueError, "same library versions"):
                    operations.run_operations(tmp, tmp, tmp)
            with patch.object(subprocess, "run", side_effect=OSError("no scanner")):
                with self.assertRaisesRegex(ValueError, "Could not validate"):
                    operations.run_operations(tmp, tmp, tmp)

    def test_review_removal_only_for_an_identical_operation_without_the_provider(self):
        with tempfile.TemporaryDirectory() as directory, patch("builtins.print"):
            tmp = Path(directory)
            receipt = {"version": "test", "name": "companion"}
            (tmp / "verified.json").write_text(json.dumps(receipt))

            def scan(command, **opts):
                folder = Path(next(x[6:] for x in command if x.startswith("--out=")))
                data = self.report(folder.name)
                data["meta"]["pair"] = receipt
                for row in data["results"]:
                    row["provider"] = None if row["name"] == "zustand" else "companion"
                    row["operation"] = dict(row["operation"], steps=["read", "write"])
                    control = row["control"]
                    control["provider"] = None
                    control["operation"]["steps"] = ["read", "write"]
                    if row["name"] == "react-native-video":
                        # A shorter passing path does not prove the same behavior.
                        control["operation"]["steps"] = ["read"]
                    if folder.name == "metro" and only_one:
                        control["operation"]["status"] = "failed"
                (folder / "results.json").write_text(json.dumps(data))
                return subprocess.CompletedProcess(command, 0)

            for only_one in (True, False):
                with patch.object(subprocess, "run", side_effect=scan):
                    out = operations.run_operations(tmp, tmp, tmp)
                result = json.loads((out / "summary.json").read_text())
                expected = [] if only_one else ["@react-native-async-storage/async-storage"]
                self.assertEqual(result["unchanged"], [] if only_one else ["zustand"])
                self.assertEqual(result["reviewRemoval"], expected)
                self.assertEqual("Review whether" in (out / "summary.md").read_text(), bool(expected))

    def test_only_fresh_candidate_receipt_reaches_scanner(self):
        matrix = json.loads((maintain.ROOT / maintain.MATRIX).read_text())
        seen = []

        def check(args, cwd, **kwargs):
            if "companion" in args:
                pair = cwd / "reports/companion/candidate-build"
                pair.mkdir(parents=True)
                (pair / "verified.json").write_text(json.dumps({"profile": profile}))

        def git(args, **kwargs):
            if "clone" in args:
                destination = Path(args[-1])
                for name in maintain.FILES:
                    (destination / name).parent.mkdir(parents=True, exist_ok=True)
                    (destination / name).write_bytes((maintain.ROOT / name).read_bytes())

        def verify(scanner, pair, output):
            self.assertEqual(scanner, Path("reviewed"))
            self.assertEqual(output, maintain.OUTPUT / "operations")
            self.assertTrue((pair / "verified.json").exists())
            seen.append(pair)

        with patch.object(subprocess, "run", side_effect=git), patch("builtins.print"), \
                patch.object(maintain, "run_operations", side_effect=verify):
            profile = "baseline"
            with self.assertRaisesRegex(ValueError, "candidate pair"):
                maintain.validate(matrix, check, "renderer.tgz", Path("reviewed"))
            self.assertFalse(seen)
            profile = "candidate"
            maintain.validate(matrix, check, "renderer.tgz", Path("reviewed"))
            self.assertEqual(len(seen), 1)
            self.assertFalse(seen[0].exists())

    def test_local_archive_and_scanner_checked_even_without_updates(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "check_registry") as registry, patch("builtins.print"), \
                patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            tmp = Path(directory)
            (tmp / "scripts").mkdir()
            (tmp / "scripts/library-scan.mjs").touch()
            archive = tmp / "renderer.tgz"
            archive.write_bytes(b"unexpected")
            (tmp / "review.patch").touch()
            with self.assertRaisesRegex(ValueError, "renderer archive"):
                maintain.main(archive, tmp)
            self.assertFalse((tmp / "review.patch").exists())
            self.assertIn("verify local inputs", (tmp / "summary.md").read_text())
            pin = json.loads((maintain.ROOT / "compatibility/catalog.json").read_text())["developmentRenderer"]
            with patch.object(maintain, "digest", return_value=pin["integrity"]):
                for head, state in [("other", ""), (pin["commit"], " M scripts/library-scan.mjs")]:
                    with patch.object(subprocess, "check_output", side_effect=[head, state]), \
                            self.assertRaisesRegex(ValueError, "clean scanner"):
                        maintain.main(archive, tmp)
            registry.assert_not_called()

    @patch.object(maintain, "check_inputs", return_value=None)
    def test_weekly_report_surfaces_regression_and_withholds_patch(self, _):
        row = dict(name="expo", base="58.1.1", target="58.1.999", companion=True, integrity="test")
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "check_registry", return_value=[]), \
                patch.object(maintain, "scan", return_value=([row], [row])), \
                patch.object(maintain, "validate", side_effect=ValueError("metro failed at seek")) as validate, \
                patch("builtins.print"), patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            tmp = Path(directory)
            (tmp / "scripts").mkdir()
            (tmp / "scripts/library-scan.mjs").touch()
            (tmp / "renderer.tgz").touch()
            with self.assertRaisesRegex(ValueError, "seek"):
                maintain.main(tmp / "renderer.tgz", tmp)
            self.assertEqual(validate.call_args.kwargs["scan_root"], tmp)
            self.assertIn("metro failed at seek", (tmp / "summary.md").read_text())
            self.assertFalse((tmp / "review.patch").exists())
