"""Make private test copies of the remaining pinned previews for the new renderer."""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile

from scripts.updates import ROOT, metadata, download


def digest(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()


def retarget(data, pin, old, new):
    if digest(data) != pin["previewIntegrity"]:
        raise ValueError("Preview integrity mismatch")
    buf = io.BytesIO()
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as src, \
            tarfile.open(fileobj=buf, mode="w") as out:
        for member in src:
            path = member.name
            if (not member.isfile() or not path.startswith("package/") or path in seen
                    or set(path.split("/")) & {"", ".", ".."} or "\\" in path):
                raise ValueError("Unexpected preview member " + path)
            seen.add(path)
            content = src.extractfile(member).read()
            if path == "package/package.json":
                pkg = json.loads(content)
                if (pkg["name"] != pin["preview"] or pkg["version"] != pin["version"]
                        or pkg["peerDependencies"]["react-native-roku"] != old):
                    raise ValueError("Unexpected preview identity or renderer peer")
                pkg["private"] = True
                pkg["version"] += "-local.1"
                pkg["peerDependencies"]["react-native-roku"] = new
                content = (json.dumps(pkg, indent=2) + "\n").encode()
            item = tarfile.TarInfo(path)
            item.size, item.mode = len(content), member.mode & 0o777
            out.addfile(item, io.BytesIO(content))
    if "package/package.json" not in seen:
        raise ValueError("Missing manifest")
    return gzip.compress(buf.getvalue(), mtime=0)


def prepare(dest, names):
    catalog = json.loads((ROOT / "compatibility/catalog.json").read_text())
    old, new = catalog["renderer"]["version"], catalog["developmentRenderer"]["version"]
    builds = {}
    for name in names:
        pin = catalog["packages"][name]
        meta = metadata(pin["preview"], pin["version"])
        data = download(meta["dist"]["tarball"], 80 << 20)
        packed = retarget(data, pin, old, new)
        file = name + ".tgz"
        (dest / file).write_bytes(packed)
        builds[name] = dict(name=pin["preview"], version=pin["version"] + "-local.1", file=file,
                            sourceIntegrity=pin["previewIntegrity"], integrity=digest(packed))
    return builds


if __name__ == "__main__":
    print(json.dumps(prepare(Path(sys.argv[1]), sys.argv[2:])))
