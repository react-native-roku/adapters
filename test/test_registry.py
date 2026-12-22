import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import maintain, registry


class RegistryChecks(unittest.TestCase):
    def setUp(self):
        self.pin = {"preview": "@react-native-roku/video-roku", "version": "6.20.0-roku.1",
                    "previewIntegrity": "sha512-expected"}
        name, version = self.pin["preview"], self.pin["version"]
        self.doc = {
            "name": name, "dist-tags": {"latest": "0.0.0-stage", "next": version},
            "versions": {"0.0.0-stage": {}, version: {
                "name": name, "version": version, "peerDependencies": {"react-native-roku": "0.88.4-rc.0"},
                "dist": {"integrity": self.pin["previewIntegrity"]}}}}

    def inspect(self):
        return registry.inspect_preview(self.pin, "0.88.4-rc.0", self.doc)

    def test_placeholder_is_reported_but_pinned_alias_remains_available(self):
        self.assertEqual(self.inspect()["latest"], "0.0.0-stage")
        self.assertIn("placeholder", registry.summary([self.inspect()]))
        self.doc["dist-tags"]["latest"] = self.pin["version"]
        self.assertNotIn("placeholder", registry.summary([self.inspect()]))

    def test_reject_drift_without_trusting_tag_names(self):
        original = self.doc
        for key, value in [("name", "different"), ("version", "1.0.0"), ("dist", {"integrity": "different"}),
                           ("peerDependencies", {"react-native-roku": "*"}), ("deprecated", "old")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.doc = copy.deepcopy(original)
                self.doc["versions"][self.pin["version"]][key] = value
                self.inspect()
        for tag in ["next", "latest"]:
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                self.doc = copy.deepcopy(original)
                self.doc["dist-tags"][tag] = "unreviewed"
                self.inspect()

    def test_registry_drift_discards_previous_proposal(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(maintain, "OUTPUT", Path(tmp)), \
                patch.object(maintain, "check_registry", side_effect=ValueError("changed preview")), \
                patch.object(maintain, "scan") as scan, patch("builtins.print"), \
                patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}):
            for name in ["review.patch", "registry.json"]:
                (Path(tmp) / name).write_text("stale")
            with self.assertRaisesRegex(ValueError, "changed preview"):
                maintain.main()
            scan.assert_not_called()
            self.assertFalse((Path(tmp) / "review.patch").exists())
            self.assertFalse((Path(tmp) / "registry.json").exists())
            self.assertIn("changed preview", (Path(tmp) / "summary.md").read_text())
