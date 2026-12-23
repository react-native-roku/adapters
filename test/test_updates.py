import io
import tarfile
import unittest
from unittest.mock import patch

from scripts import updates, maintain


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
            for name, text in [("package.json", b'{"name":"expo","version":"1.0.0","react-native-roku":{"entry":"./a.roku.ts"}}'),
                               ("a.roku.ts", b"throw Error()"), ("other.native.ts", b""),
                               ("build/async-require/messageSocket.js", b"throw Error()"),
                               ("build/async-require/messageSocket.android.js", b""),
                               ("build/async-require/messageSocket.native.js", b""),
                               ("a.d.ts", b"export class A {}"), ("src/NativeView.ts", b"example")]:
                info = tarfile.TarInfo("package/" + name)
                info.size = len(text)
                tar.addfile(info, io.BytesIO(text))
        archive = data.getvalue()
        digest = updates.base64.b64encode(updates.hashlib.sha512(archive).digest()).decode()
        meta = {"name": "expo", "version": "1.0.0", "dist": {"tarball": "x"}}
        with patch.object(updates, "download", return_value=archive):
            hashes, _, declaration, files = updates.inspect_archive(meta, "sha512-" + digest)
            self.assertEqual(set(hashes), {"a.d.ts", "src/NativeView.ts", "build/async-require/messageSocket.js"})
            self.assertEqual(declaration, {"entry": "./a.roku.ts"})
            self.assertEqual(files, {"a.roku.ts"})

    def test_ownership_review_uses_verified_archives_and_reports_each_version_once(self):
        declaration = {"nativeModules": {"Example": "./native.ts"}}
        original = ({}, None, None, {"old.roku.js"})
        old = {"version": updates.PACKAGES["expo"]["upstream"],
               "dist": {"integrity": updates.PACKAGES["expo"]["integrity"]}}
        new = {"version": "99.0.1", "dist": {"integrity": "new"}}
        for field, files, expected in [
            (None, {"old.roku.js"}, False), (declaration, set(), True),
            (None, {"old.roku.js", "src/foo.roku.tsx"}, True),
        ]:
            with patch.object(updates, "metadata", side_effect=[old, new]), \
                    patch.object(updates, "inspect_archive", side_effect=[original, ({}, None, field, files)]):
                row = updates.compare(("expo", "latest"))
            self.assertEqual("upstreamRoku" in row, expected)
            summary = maintain.dashboard([row], [row], "Test")
            self.assertEqual(summary.count("Review upstream Roku support"), int(expected))
            self.assertEqual(summary.count("- expo 99.0.1"), int(expected))
            self.assertNotIn("old.roku.js", summary)

    def test_hidden_changes_in_a_development_override_prompt_one_review(self):
        name = "expo-font"
        key = "build/FontHooks.js"
        old = {"version": updates.PACKAGES[name]["upstream"],
               "dist": {"integrity": updates.PACKAGES[name]["integrity"]}}
        new = {"version": "99.0.1", "dist": {"integrity": "new"}}
        for value, expected in [("before", False), ("after", True), (None, True)]:
            before = ({key: "before"}, None, None, set())
            after = ({key: value} if value else {}, None, None, set())
            with patch.object(updates, "metadata", side_effect=[old, new]), \
                    patch.object(updates, "inspect_archive", side_effect=[before, after]):
                row = updates.compare((name, "latest"))
            self.assertEqual(row.get("changedOverrides", []), [key] if expected else [])
            summary = maintain.dashboard([row], [row], "Review")
            self.assertEqual(summary.count(key), int(expected))
            self.assertNotIn("blockers", row)
        self.assertIn("build/FontHooks.native.js", updates.override_sources(name))
        self.assertEqual(updates.override_sources("react-native-video"), set())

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
