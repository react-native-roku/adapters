import io
import json
import tarfile
import unittest
from unittest.mock import patch

from scripts import css_preview as css


class CSSPreviewTest(unittest.TestCase):
    def candidate(self, **changes):
        catalog = json.loads((css.ROOT / "compatibility/catalog.json").read_text())
        pin = catalog["packages"][css.PACKAGE]
        manifest = {
            "name": pin["preview"], "version": pin["version"],
            "peerDependencies": {"react-native-roku": catalog["renderer"]["version"], "react": ">=18"},
            "publishConfig": {"access": "public", "tag": "next"},
            "rokuSource": {"integrity": pin["integrity"], "commit": catalog["sources"]["nativewind"]["commit"]},
            "homepage": "https://example.invalid/interop",
            **changes,
        }
        original = io.BytesIO()
        with tarfile.open(fileobj=original, mode="w:gz") as archive:
            for path, body in [("package.json", json.dumps(manifest).encode()), ("roku/platform.ts", b"original")]:
                item = tarfile.TarInfo("package/" + path)
                item.size = len(body)
                archive.addfile(item, io.BytesIO(body))
        with patch.object(css, "digest", return_value=pin["previewIntegrity"]):
            return css.prepare(original.getvalue())

    def test_exact_published_archive_required(self):
        with self.assertRaisesRegex(ValueError, "published"):
            css.prepare(b"not a reviewed release")

    def test_rejects_test_only_or_executable_release(self):
        for changes in ({"private": True}, {"scripts": {"install": "unexpected"}}, {"version": "0.2.7-local.1"}):
            with self.assertRaisesRegex(ValueError, "metadata"):
                self.candidate(**changes)

    def test_reproducible_peer_only_change(self):
        data = self.candidate()
        self.assertEqual(data, self.candidate())
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            self.assertEqual(archive.extractfile("package/roku/platform.ts").read(), b"original")
            pkg = json.load(archive.extractfile("package/package.json"))
            self.assertEqual(pkg["version"], css.VERSION)
            self.assertEqual(pkg["peerDependencies"], {"react-native-roku": css.RENDERER, "react": ">=18"})
            self.assertEqual(pkg["publishConfig"]["tag"], "next")
            self.assertIn(css.VERSION, archive.extractfile("package/README.md").read().decode())
