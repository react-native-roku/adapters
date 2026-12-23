import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from scripts import maintain, css_port, updates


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
        return data, dict(preview=pkg["name"], version=pkg["version"], previewIntegrity=css_port.digest(data))

    def test_css_uses_the_published_bytes_including_the_old_peer(self):
        data, pin = self.fixture()
        pin.update(upstream="1.1.1", integrity=pin["previewIntegrity"])
        with tempfile.TemporaryDirectory() as directory, patch.object(css_port, "metadata", return_value={"dist": {"tarball": "fixture"}}), \
                patch.object(css_port, "download", return_value=data), patch.object(css_port, "patched_css", return_value={}), \
                patch.object(css_port, "ROOT", Path(directory)):
            folder = Path(directory) / "compatibility"
            folder.mkdir()
            (folder / "catalog.json").write_text(json.dumps({"packages": {css_port.CSS: pin}}))
            archive = css_port.prepare(folder, [css_port.CSS])[css_port.CSS]
            self.assertEqual((folder / archive["file"]).read_bytes(), data)
            self.assertEqual(archive["version"], "1.1.1")
            self.assertEqual(archive["integrity"], pin["previewIntegrity"])

    def test_only_the_reviewed_css_source_changes_are_allowed(self):
        base, _ = self.fixture("package/src/original.ts")
        preview, _ = self.fixture("package/src/extra.ts")
        pin = dict(integrity=css_port.digest(base), previewIntegrity=css_port.digest(preview))
        with patch.object(css_port, "patched_css", return_value={}):
            with self.assertRaisesRegex(ValueError, "src/extra.ts, src/original.ts"):
                css_port.verify_css(base, preview, pin)
            css_port.verify_css(base, base, {**pin, "previewIntegrity": pin["integrity"]})
        with self.assertRaisesRegex(ValueError, "Unexpected CSS Interop archive"):
            css_port.verify_css(base + b"x", preview, pin)
        with self.assertRaisesRegex(ValueError, "Only CSS Interop"):
            css_port.prepare(None, ["expo"])

    def test_reject_drift_and_unsafe_input(self):
        data, pin = self.fixture()
        with self.assertRaisesRegex(ValueError, "integrity"):
            css_port.check_preview(data + b"x", pin)
        with self.assertRaisesRegex(ValueError, "identity"):
            css_port.check_preview(data, {**pin, "version": "1.1.0"})
        with self.assertRaisesRegex(ValueError, "member"):
            css_port.check_preview(*self.fixture("package/../file"))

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
