"""Identify a source build independently of gzip and tar metadata."""
import hashlib
import json
import sys
import tarfile
from pathlib import PurePosixPath


def content_digest(archive, commit, version):
    files = {}
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            path = PurePosixPath(member.name)
            if (not member.isfile() or path.as_posix() != member.name
                    or not member.name.startswith("package/") or ".." in path.parts
                    or member.name in files):
                raise ValueError("Unexpected renderer archive entry: " + member.name)
            data = tar.extractfile(member).read()
            files[member.name] = [member.mode, hashlib.sha256(data).hexdigest()]
        provenance = json.load(tar.extractfile("package/provenance.json"))
        if (provenance.get("commit") != commit or provenance.get("clean") is not True
                or provenance.get("version") != version or provenance.get("mode") != "snapshot"
                or provenance.get("name") != "react-native-roku"):
            raise ValueError("Expected the pinned clean renderer snapshot")
    manifest = json.dumps(files, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(manifest).hexdigest()


if __name__ == "__main__":
    print(content_digest(*sys.argv[1:]))
