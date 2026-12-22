import io
import tarfile
import unittest
from unittest.mock import patch

from scripts import updates


class UpstreamTest(unittest.TestCase):
    def test_declaration_removals_and_additions(self):
        self.assertEqual(updates.changed({"a": 4, "b": 3}, {"b": 2, "c": 1}), ["a", "b", "c"])

    def test_registry_only(self):
        with self.assertRaises(ValueError):
            updates.download("https://example.org/", 10)

    @patch.object(updates, "download", return_value=b"bad archive")
    def test_integrity_before_inspection(self, _):
        with self.assertRaisesRegex(ValueError, "Integrity"):
            updates.inspect_archive({"name": "expo", "dist": {"tarball": "x"}}, "sha512-invalid")

    def test_archive_is_read_as_data(self):
        data = io.BytesIO()
        with tarfile.open(fileobj=data, mode="w:gz") as tar:
            for name, text in [("package.json", b'{"name":"expo","version":"1.0.0"}'),
                               ("a.d.ts", b"export class A {}"), ("src/NativeView.ts", b"example")]:
                info = tarfile.TarInfo("package/" + name)
                info.size = len(text)
                tar.addfile(info, io.BytesIO(text))
        archive = data.getvalue()
        digest = updates.base64.b64encode(updates.hashlib.sha512(archive).digest()).decode()
        meta = {"name": "expo", "version": "1.0.0", "dist": {"tarball": "x"}}
        with patch.object(updates, "download", return_value=archive):
            self.assertEqual(set(updates.inspect_archive(meta, "sha512-" + digest)[0]),
                             {"a.d.ts", "src/NativeView.ts"})

    def test_missing_patch_target_fails(self):
        self.assertFalse(updates.patch_applies({}))

    @patch.object(updates, "metadata")
    def test_pinned_digest_drift(self, meta):
        meta.return_value = {"dist": {"integrity": "changed"}}
        with self.assertRaisesRegex(ValueError, "Baseline integrity"):
            updates.compare(("expo", "latest"))

    def test_proposals_preserve_history_and_skip_scoped_and_major_updates(self):
        matrix = {"previous": {"expo": {"version": "58.1.0"}},
                  "candidate": {"expo": {"version": "58.1.2"}}}
        cases = [("expo", "58.1.1", True), ("scoped", "58.1.3", False),
                 ("major", "59.0.0", True), ("minor", "58.2.1", True),
                 ("new", "58.1.4", True)]
        updates.patch_updates([dict(name=name, base="58.1.1", target=target,
                                    integrity="digest", companion=companion)
                               for name, target, companion in cases], matrix)
        self.assertEqual(matrix["previous"]["expo"]["version"], "58.1.0")
        self.assertEqual(matrix["candidate"], {"expo": {"version": "58.1.2"},
                                              "new": {"version": "58.1.4", "integrity": "digest"}})
