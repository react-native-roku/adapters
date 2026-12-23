import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from scripts import maintain, retarget, updates


class ReleaseInputTest(unittest.TestCase):
    def fixture(self, filename="package/index.js"):
        pkg = {"name": "@example/fixture", "version": "1.1.1",
               "peerDependencies": {"react-native-roku": "1.0.0", "react": "19"}}
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as out:
            for path, data in [("package/package.json", json.dumps(pkg).encode()), (filename, b"original")]:
                member = tarfile.TarInfo(path)
                member.size = len(data)
                out.addfile(member, io.BytesIO(data))
        data = buf.getvalue()
        return data, dict(preview=pkg["name"], version=pkg["version"], previewIntegrity=retarget.digest(data))

    def test_private_retarget_preserves_code_and_ordinary_peers(self):
        data, pin = self.fixture()
        result = retarget.retarget(data, pin, "1.0.0", "1.0.1-rc.0")
        self.assertEqual(result, retarget.retarget(data, pin, "1.0.0", "1.0.1-rc.0"))
        with tarfile.open(fileobj=io.BytesIO(result), mode="r:gz") as archive:
            self.assertEqual(archive.extractfile("package/index.js").read(), b"original")
            pkg = json.load(archive.extractfile("package/package.json"))
            self.assertTrue(pkg["private"])
            self.assertEqual(pkg["version"], "1.1.1-local.1")
            self.assertEqual(pkg["peerDependencies"], {"react": "19", "react-native-roku": "1.0.1-rc.0"})

    def test_only_the_reviewed_css_source_changes_are_allowed(self):
        base, _ = self.fixture("package/src/original.ts")
        preview, _ = self.fixture("package/src/extra.ts")
        pin = dict(integrity=retarget.digest(base), previewIntegrity=retarget.digest(preview))
        with patch.object(retarget, "patched_css", return_value={}):
            with self.assertRaisesRegex(ValueError, "src/extra.ts, src/original.ts"):
                retarget.verify_css(base, preview, pin)
            retarget.verify_css(base, base, {**pin, "previewIntegrity": pin["integrity"]})
        with self.assertRaisesRegex(ValueError, "Unexpected CSS Interop archive"):
            retarget.verify_css(base + b"x", preview, pin)
        with self.assertRaisesRegex(ValueError, "Only CSS Interop"):
            retarget.prepare(None, ["expo"])

    def test_reject_drift_and_unsafe_input(self):
        data, pin = self.fixture()
        with self.assertRaisesRegex(ValueError, "integrity"):
            retarget.retarget(data + b"x", pin, "1.0.0", "1.0.1")
        with self.assertRaisesRegex(ValueError, "peer"):
            retarget.retarget(data, pin, "1.1.0", "1.0.1")
        with self.assertRaisesRegex(ValueError, "member"):
            retarget.retarget(*self.fixture("package/../file"), "1.0.0", "1.0.1")

    def test_incompatible_candidate_withholds_patch_and_names_the_contract(self):
        row = dict(name="react-native-video", group="Video", base="6.20.0", target="6.20.1",
                   fields=[], files=[], companion=True, integrity="test",
                   contract={"blockers": ["Removed VideoNativeProps.onVideoEnd"]})
        matrix = {"candidate": {}}
        updates.patch_updates([row], matrix)
        self.assertEqual(matrix["candidate"], {})
        with tempfile.TemporaryDirectory() as directory, patch.object(maintain, "OUTPUT", Path(directory)), \
                patch.object(maintain, "check_registry", return_value=[]), \
                patch.object(maintain, "scan", return_value=([row], [row])), patch("builtins.print"), \
                patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": ""}), patch.object(maintain, "validate") as run:
            with self.assertRaisesRegex(ValueError, "required API"):
                maintain.main()
            run.assert_not_called()
            self.assertIn("onVideoEnd", (Path(directory) / "summary.md").read_text())
            self.assertFalse((Path(directory) / "review.patch").exists())
