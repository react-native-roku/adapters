import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path

from scripts.renderer_manifest import content_digest


class RendererManifestTest(unittest.TestCase):
    def test_only_the_compression_wrapper_can_change(self):
        commit = "a" * 40
        provenance = dict(name="react-native-roku", mode="snapshot", clean=True, commit=commit, version="1.0.0")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "candidate.tgz"

            def pack(name="src/index.ts", mode=0o644, text="value"):
                with tarfile.open(path, "w:gz") as tar:
                    for file, data in [("provenance.json", json.dumps(provenance)), (name, text)]:
                        member = tarfile.TarInfo("package/" + file)
                        member.size = len(data.encode())
                        member.mode = mode
                        tar.addfile(member, io.BytesIO(data.encode()))
                return content_digest(path, commit, "1.0.0")

            expected = pack()
            data = bytearray(path.read_bytes())
            data[9] = 19 if data[9] != 19 else 3
            path.write_bytes(data)
            self.assertEqual(content_digest(path, commit, "1.0.0"), expected)
            with self.assertRaisesRegex(ValueError, "pinned"):
                content_digest(path, "b" * 40, "1.0.0")
            self.assertNotEqual(pack(name="src/other.ts"), expected)
            self.assertNotEqual(pack(mode=0o755), expected)
            self.assertNotEqual(pack(text="changed"), expected)
            with self.assertRaisesRegex(ValueError, "Unexpected"):
                pack(name="../outside")
