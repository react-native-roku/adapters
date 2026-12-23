import io
import json
import subprocess
import tarfile
import tempfile
from pathlib import Path
from unittest.mock import patch
import unittest

from scripts.reference import CATALOG, PEER, VERSION, apply_binding, digest, replay, review

BASE = {"name": "a", "version": "1.0.0", "files": ["src", "lib"], "main": "lib/index.js",
        "peerDependencies": {"react": "*"}, "scripts": {"prepare": "never-run"}}
BINDING = {"nativeModules": {"Test": "./roku/test.ts"}}
FILES = {"roku/test.ts": b"export default () => ({})"}
SOURCES = {"src/index.ts": b"export {}"}


def archive(extra=None):
    buf = io.BytesIO()
    items = {"package.json": json.dumps(BASE).encode(), **SOURCES, "lib/index.js": b"compiled"}
    with tarfile.open(fileobj=buf, mode="w:gz") as out:
        for path, data in {**items, **(extra or {})}.items():
            info = tarfile.TarInfo("package/" + path)
            info.size = len(data)
            out.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def make(data, integrity=None):
    return replay(data, integrity or digest(data), "a", "1.0.0", SOURCES, BINDING, "roku", FILES)


class ReplayTests(unittest.TestCase):
    def test_private_repeatable_and_preserves_upstream(self):
        data = archive()
        result = make(data)
        self.assertEqual(make(data), result)
        with tarfile.open(fileobj=io.BytesIO(result)) as t:
            manifest = json.load(t.extractfile("package/package.json"))
            self.assertTrue(manifest.pop("private"))
            self.assertEqual(manifest.pop(PEER), BINDING)
            self.assertEqual(manifest.pop("peerDependenciesMeta"), {PEER: {"optional": True}})
            self.assertEqual(manifest["peerDependencies"].pop(PEER), VERSION)
            self.assertEqual(manifest["files"].pop(), "roku")
            self.assertEqual(manifest, BASE)
            self.assertEqual(t.extractfile("package/lib/index.js").read(), b"compiled")
            self.assertEqual(t.extractfile("package/roku/test.ts").read(), FILES["roku/test.ts"])

    def test_changed_or_unsafe_input_requires_review(self):
        with self.assertRaisesRegex(ValueError, "integrity"):
            make(archive(), "sha512-no")
        for path in ("src/new.ts", "src/index.ts", "../escape", "roku/test.ts", "a\\b"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                make(archive({path: b"changed"}))
        for change in ({PEER: {}}, {"version": "1.1.0"}, {"dependencies": {PEER: "*"}}):
            with self.assertRaises(ValueError):
                make(archive({"package.json": json.dumps({**BASE, **change}).encode()}))

    def test_no_substitution_or_missing_entry(self):
        for binding in ({"entry": "./roku/test.ts"}, {"nativeModules": {"test": "./no.js"}}, {}):
            with self.assertRaises(ValueError):
                apply_binding(BASE, binding, "roku", FILES)

    def test_review_rejects_changes_outside_the_binding(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            package = root / "packages/a"
            manifest = package / "package.json"

            def git(*args):
                return subprocess.check_output(["git", "-c", "commit.gpgSign=false",
                    "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                    "-c", "core.hooksPath=/dev/null", *args], cwd=root).decode().strip()

            def commit(pkg):
                manifest.write_text(json.dumps(pkg))
                git("add", ".")
                git("commit", "-qm", "fixture")

            git("init", "-q")
            (package / "src").mkdir(parents=True)
            (package / "src/index.ts").write_bytes(SOURCES["src/index.ts"])
            commit(BASE)
            pin = {"packages": {"a": {"repo": "a", "upstream": BASE["version"]}},
                   "sources": {"a": {"base": git("rev-parse", "HEAD")}}}
            (package / "roku").mkdir()
            (package / "roku/test.ts").write_bytes(FILES["roku/test.ts"])
            pkg = apply_binding(BASE, BINDING, "roku", FILES)
            with patch.dict(CATALOG, pin):
                commit(pkg)
                self.assertEqual(review(package)[-2:], (FILES, SOURCES))
                for key, value in (("main", "roku/test.ts"), ("peerDependenciesMeta", {}),
                                   ("scripts", {}), ("dependencies", {PEER: VERSION})):
                    commit({**pkg, key: value})
                    with self.assertRaisesRegex(ValueError, "manifest"):
                        review(package)
                (root / "unrelated").write_text("oops")
                commit(pkg)
                with self.assertRaisesRegex(ValueError, "Unexpected fork delta"):
                    review(package)
